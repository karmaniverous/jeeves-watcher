/**
 * @module vcs/commitMessage/settings
 * A root's commit-message settings from the live config (0.24.0 Design 10): the root's `vcs.commitMessage` override, else the root-level section, with core defaults filled in. Pure.
 */

import {
  normalizeWatchPaths,
  VCS_DEFAULTS,
} from '@karmaniverous/jeeves-watcher-core';

import type { JeevesWatcherConfig } from '../../config/types';
import { pathKey } from '../gitExec';
import { watchRootOf } from '../maxFileBytes';

/** Everything one commit-message generator is built from. */
export interface CommitMessageSettings {
  /** Whether AI messages are on. */
  enabled: boolean;
  /** `anthropic` or `bedrock` (anything else: template messages). */
  provider: string;
  /** The model the provider serves. */
  model: string;
  /** Bedrock region (`bedrock` only). */
  region?: string;
  /** Bedrock inference profile ARN, sent as the model id (`bedrock` only). */
  inferenceProfileArn?: string;
  /** Output-token budget of one request. */
  maxTokens: number;
  /** Model-specific request fields, sent as is. */
  requestFields?: Record<string, unknown>;
  /** The configured API key (`anthropic`). */
  apiKey?: string;
}

/**
 * A root's commit-message settings under `config`.
 *
 * @param config - The current config (read at each commit).
 * @param root - The root directory.
 * @returns The settings, defaults filled in.
 */
export function resolveCommitMessageSettings(
  config: JeevesWatcherConfig,
  root: string,
): CommitMessageSettings {
  const key = pathKey(root);
  const entry = normalizeWatchPaths(config.watch.paths).find(
    (e) =>
      e.vcs?.commitMessage !== undefined &&
      pathKey(watchRootOf(e.path)) === key,
  );
  const section = entry?.vcs?.commitMessage ?? config.vcs?.commitMessage;
  const defaults = VCS_DEFAULTS.commitMessage;
  return {
    enabled: section?.enabled ?? defaults.enabled,
    provider: section?.provider ?? defaults.provider,
    model: section?.model ?? defaults.model,
    maxTokens: section?.maxTokens ?? defaults.maxTokens,
    ...(section?.region === undefined ? {} : { region: section.region }),
    ...(section?.inferenceProfileArn === undefined
      ? {}
      : { inferenceProfileArn: section.inferenceProfileArn }),
    ...(section?.requestFields === undefined
      ? {}
      : { requestFields: section.requestFields }),
    ...(section?.apiKey === undefined ? {} : { apiKey: section.apiKey }),
  };
}
