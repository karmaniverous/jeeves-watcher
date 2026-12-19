/**
 * @module vcs/commitMessage/source
 * One root's commit-message generator, read from the live config at each commit (0.24.0 Design 10): the settings are resolved anew, and a generator is built only when they differ from the last commit's, so a config reload applies at the next commit. No I/O of its own.
 */

import type pino from 'pino';

import type { JeevesWatcherConfig } from '../../config/types';
import type { CommitMessageWriter } from '../CommitMessageGenerator';
import { buildCommitMessageGenerator } from './buildGenerator';
import {
  type CommitMessageSettings,
  resolveCommitMessageSettings,
} from './settings';

/** Gives the generator to use for the commit being made, if any. */
export type CommitMessageSource = () => Promise<
  CommitMessageWriter | undefined
>;

/** A fixed generator, or a source read at each commit. */
export type CommitMessageInput = CommitMessageWriter | CommitMessageSource;

/** Builds a generator from settings (tests replace it). */
export type BuildCommitMessageGenerator = (
  settings: CommitMessageSettings,
  logger: pino.Logger,
) => Promise<CommitMessageWriter | undefined>;

/**
 * The source of one root's generator.
 *
 * @param getConfig - The live config.
 * @param root - The root directory.
 * @param logger - The root's logger.
 * @param build - The generator factory.
 * @returns The source.
 */
export function createCommitMessageSource(
  getConfig: () => JeevesWatcherConfig,
  root: string,
  logger: pino.Logger,
  build: BuildCommitMessageGenerator = buildCommitMessageGenerator,
): CommitMessageSource {
  let lastKey: string | undefined;
  let current: Promise<CommitMessageWriter | undefined> =
    Promise.resolve(undefined);
  return () => {
    const settings = resolveCommitMessageSettings(getConfig(), root);
    const key = JSON.stringify(settings);
    if (key !== lastKey) {
      lastKey = key;
      current = build(settings, logger);
    }
    return current;
  };
}
