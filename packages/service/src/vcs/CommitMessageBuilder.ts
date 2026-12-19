/**
 * @module vcs/CommitMessageBuilder
 * Builds commit messages — both template-based and AI-generated.
 */

import type pino from 'pino';

import { normalizeError } from '../util/normalizeError';
import type {
  CommitMessageInput,
  CommitMessageSource,
} from './commitMessage/source';
import { runGit } from './runGit';
import type { PendingReversion } from './types';

/**
 * Builds commit messages for VCS commits.
 * Supports template-based messages and AI-generated messages with fallback.
 */
export class CommitMessageBuilder {
  private readonly rootPath: string;
  private readonly logger: pino.Logger;
  private readonly generator: CommitMessageSource;

  /**
   * @param rootPath - The root directory.
   * @param logger - Logger.
   * @param generator - A fixed generator, or a source read at each commit
   *   (0.24.0 Design 10); absent, every message is the template.
   */
  constructor(
    rootPath: string,
    logger: pino.Logger,
    generator?: CommitMessageInput,
  ) {
    this.rootPath = rootPath;
    this.logger = logger;
    this.generator =
      typeof generator === 'function'
        ? generator
        : () => Promise.resolve(generator);
  }

  /**
   * Build the template commit message (no AI).
   */
  buildTemplateMessage(
    fileCount: number,
    isBaseline: boolean,
    pendingReversions: readonly PendingReversion[],
  ): string {
    if (pendingReversions.length === 0) {
      if (isBaseline) {
        return `baseline: batch (${String(fileCount)} files)`;
      }
      const timestamp = new Date().toISOString();
      return `watcher: batch ${timestamp} (${String(fileCount)} files)`;
    }

    // Count total reverted files across all pending reversions
    const revertedPaths = new Set(pendingReversions.flatMap((r) => r.paths));
    const revertedCount = revertedPaths.size;
    const otherCount = fileCount - revertedCount;

    // Use the first reversion's glob and commit for the message
    const { glob, commit } = pendingReversions[0];
    const shortCommit = commit.slice(0, 7);

    let message = `revert: ${glob} to ${shortCommit} — restored ${String(revertedCount)} files`;
    if (otherCount > 0) {
      message += ` (+ ${String(otherCount)} other changes)`;
    }

    return message;
  }

  /**
   * Build the commit message, using AI when available with template fallback.
   */
  async buildCommitMessage(
    files: string[],
    isBaseline: boolean,
    pendingReversions: readonly PendingReversion[],
  ): Promise<string> {
    const fileCount = files.length;
    const templateMessage = this.buildTemplateMessage(
      fileCount,
      isBaseline,
      pendingReversions,
    );

    try {
      const generator = await this.generator();
      if (!generator) return templateMessage;
      const diffSummary = await this.getStagedDiff();
      const aiMessage = await generator.generate(files, diffSummary);

      if (!aiMessage) {
        this.logger.warn(
          'AI commit message generation returned null; using template',
        );
        return templateMessage;
      }

      // For reversions: prefix with revert info + AI description
      if (pendingReversions.length > 0) {
        const { glob, commit } = pendingReversions[0];
        const shortCommit = commit.slice(0, 7);
        return `revert: ${glob} to ${shortCommit} — ${aiMessage}`;
      }

      return aiMessage;
    } catch (error) {
      this.logger.warn(
        { err: normalizeError(error) },
        'AI commit message generation failed; using template',
      );
      return templateMessage;
    }
  }

  /**
   * Get the staged diff for AI context.
   */
  private async getStagedDiff(): Promise<string> {
    try {
      const { stdout: stat } = await runGit(this.rootPath, [
        'diff',
        '--cached',
        '--stat',
      ]);
      const { stdout: patch } = await runGit(this.rootPath, [
        'diff',
        '--cached',
      ]);
      return `${stat}\n${patch}`;
    } catch {
      return '';
    }
  }
}
