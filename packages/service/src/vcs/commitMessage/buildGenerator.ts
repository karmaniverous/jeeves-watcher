/**
 * @module vcs/commitMessage/buildGenerator
 * Builds the commit-message generator one set of settings describes (0.24.0 Designs 5 and 10), or none when the settings cannot work: disabled, no key for `anthropic`, no region or no Bedrock model id for `bedrock`, an unknown provider. Each case is warned about once, here, so a reload's mistake shows at the next commit. Reads the OpenClaw key file for `anthropic`; builds an AWS client for `bedrock`.
 */

import type pino from 'pino';

import {
  clientRegion,
  createBedrockClient,
  resolveBedrockRegion,
} from '../../bedrock/client';
import { normalizeError } from '../../util/normalizeError';
import { CommitMessageGenerator } from '../CommitMessageGenerator';
import { resolveCommitMessageApiKey } from '../resolveCommitMessageApiKey';
import {
  COMMIT_MESSAGE_TIMEOUT_MS,
  createAnthropicClient,
} from './anthropicClient';
import { createBedrockConverseClient } from './bedrockClient';
import type { CommitMessageSettings } from './settings';

/** The config section every key below lives in. */
const SECTION = 'vcs.commitMessage';

/**
 * The generator for `settings`, or `undefined` (template messages).
 *
 * @param settings - One root's resolved settings.
 * @param logger - Where a setting that cannot work is warned about.
 * @returns The generator, or `undefined`.
 */
export async function buildCommitMessageGenerator(
  settings: CommitMessageSettings,
  logger: pino.Logger,
): Promise<CommitMessageGenerator | undefined> {
  if (!settings.enabled) return undefined;
  if (settings.provider === 'anthropic') return anthropic(settings, logger);
  if (settings.provider === 'bedrock') return bedrock(settings, logger);
  logger.warn(
    { provider: settings.provider },
    'Unsupported commit message provider; use "anthropic" or "bedrock". Commits use template messages.',
  );
  return undefined;
}

/** The Anthropic generator, when a key resolves. */
function anthropic(
  settings: CommitMessageSettings,
  logger: pino.Logger,
): CommitMessageGenerator | undefined {
  const apiKey = resolveCommitMessageApiKey(
    settings.provider,
    settings.apiKey,
    logger,
  );
  // resolveCommitMessageApiKey has warned when no key resolves.
  if (!apiKey) return undefined;
  return new CommitMessageGenerator(
    createAnthropicClient({
      model: settings.model,
      maxTokens: settings.maxTokens,
      apiKey,
      ...(settings.requestFields
        ? { requestFields: settings.requestFields }
        : {}),
    }),
    { id: settings.model, configKey: `${SECTION}.model` },
    logger,
  );
}

/** The Bedrock generator, when a model id and a region resolve. */
async function bedrock(
  settings: CommitMessageSettings,
  logger: pino.Logger,
): Promise<CommitMessageGenerator | undefined> {
  if (settings.apiKey !== undefined) {
    logger.warn(
      { key: `${SECTION}.apiKey` },
      `${SECTION}.apiKey is ignored for provider "bedrock" (AWS credentials come from the credential chain)`,
    );
  }
  const arn = settings.inferenceProfileArn;
  if (arn === undefined && !settings.model.includes('.')) {
    logger.warn(
      { model: settings.model },
      `${SECTION}.model "${settings.model}" is not a Bedrock model id (e.g. "us.anthropic.claude-haiku-5-5"); set it or ${SECTION}.inferenceProfileArn. Commits use template messages.`,
    );
    return undefined;
  }
  let region;
  try {
    region = resolveBedrockRegion(settings, SECTION);
  } catch (error) {
    logger.warn(
      { err: normalizeError(error) },
      'Commit messages use template messages',
    );
    return undefined;
  }
  const client = createBedrockClient({
    ...(region === undefined ? {} : { region }),
    requestTimeoutMs: COMMIT_MESSAGE_TIMEOUT_MS,
  });
  if (!(await clientRegion(client))) {
    logger.warn(
      `Bedrock commit messages have no AWS region: set ${SECTION}.region, ${SECTION}.inferenceProfileArn or AWS_REGION. Commits use template messages.`,
    );
    return undefined;
  }
  return new CommitMessageGenerator(
    createBedrockConverseClient({
      client,
      modelId: arn ?? settings.model,
      maxTokens: settings.maxTokens,
      ...(settings.requestFields
        ? { requestFields: settings.requestFields }
        : {}),
    }),
    arn === undefined
      ? { id: settings.model, configKey: `${SECTION}.model` }
      : { id: arn, configKey: `${SECTION}.inferenceProfileArn` },
    logger,
  );
}
