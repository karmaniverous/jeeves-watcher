/**
 * @module vcs/CommitMessageGenerator
 * Generates AI commit messages through a provider client (Anthropic Messages or Bedrock Converse, 0.24.0 Design 5): the prompt, diff truncation and length cap live here; any failure returns null (template message). A model the provider answers with HTTP 404 (retired or unknown) is warned about once per process, naming the model and its config key.
 */

import type pino from 'pino';

import { normalizeError } from '../util/normalizeError';
import {
  CommitMessageCallError,
  type CommitMessageClient,
} from './commitMessage/client';

/** Maximum characters of diff to send to the AI. */
const MAX_DIFF_CHARS = 4000;

/** Maximum length of the generated commit message. */
const MAX_MESSAGE_LENGTH = 100;

/** System prompt for the commit message generator. */
const SYSTEM_PROMPT =
  'You are a commit message generator. Given file changes, produce a single concise one-line commit message. No prefix. No punctuation at end';

/** Models already reported as answering 404 in this process. */
const modelsReportedMissing = new Set<string>();

/** Writes a commit message for staged changes, or null for the template. */
export interface CommitMessageWriter {
  /**
   * Write the message.
   *
   * @param files - Changed file paths.
   * @param diffSummary - Combined diff output (stat + patch).
   * @returns A one-line message, or null.
   */
  generate: (files: string[], diffSummary: string) => Promise<string | null>;
}

/** The model a generator calls, as the missing-model warning names it. */
export interface CommitMessageModel {
  /** The model id sent (the profile ARN when one is set). */
  id: string;
  /** The config key that names it. */
  configKey: string;
}

/**
 * Generates AI commit messages through one provider client.
 */
export class CommitMessageGenerator implements CommitMessageWriter {
  private readonly client: CommitMessageClient;
  private readonly model: CommitMessageModel;
  private readonly logger: pino.Logger;

  /**
   * @param client - The provider call.
   * @param model - The model id and its config key.
   * @param logger - Logger.
   */
  constructor(
    client: CommitMessageClient,
    model: CommitMessageModel,
    logger: pino.Logger,
  ) {
    this.client = client;
    this.model = model;
    this.logger = logger;
  }

  /**
   * Generate a commit message from file changes.
   *
   * @param files - List of changed file paths.
   * @param diffSummary - Combined diff output (stat + patch).
   * @returns A one-line commit message, or null on failure.
   */
  async generate(files: string[], diffSummary: string): Promise<string | null> {
    const truncatedDiff = diffSummary.slice(0, MAX_DIFF_CHARS);
    const userPrompt = `Files changed:\n${files.join('\n')}\n\nDiff:\n${truncatedDiff}`;

    let text: string | undefined;
    try {
      text = await this.client.complete(SYSTEM_PROMPT, userPrompt);
    } catch (error) {
      if (error instanceof CommitMessageCallError && error.status === 404) {
        this.reportMissingModel(error.message);
      } else if (error instanceof CommitMessageCallError) {
        this.logger.warn(
          { status: error.status, body: error.message },
          'Commit message provider returned an error',
        );
      } else {
        this.logger.warn(
          { err: normalizeError(error) },
          'Failed to generate AI commit message',
        );
      }
      return null;
    }

    const message = text?.trim().slice(0, MAX_MESSAGE_LENGTH);
    if (!message) {
      this.logger.warn(
        { model: this.model.id },
        'Commit message provider returned no text content',
      );
      return null;
    }
    this.logger.debug({ message }, 'AI commit message generated');
    return message;
  }

  /**
   * Warn once per process that the configured model answered 404 (retired
   * or unknown); later 404s for the same model log at debug. Commit
   * messages fall back to the template either way.
   */
  private reportMissingModel(body: string): void {
    const { id, configKey } = this.model;
    if (modelsReportedMissing.has(id)) {
      this.logger.debug(
        { model: id, status: 404 },
        'Commit message model not found; using template message',
      );
      return;
    }
    modelsReportedMissing.add(id);
    this.logger.warn(
      { model: id, configKey, status: 404, body },
      `Commit message model "${id}" was not found (HTTP 404; retired or unknown). Set ${configKey} to a current model; until then commits use template messages. Reported once per process.`,
    );
  }
}
