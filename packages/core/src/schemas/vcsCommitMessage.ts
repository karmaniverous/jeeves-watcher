/**
 * @module schemas/vcsCommitMessage
 * The `vcs.commitMessage` schema (0.24.0 Design 5): provider (anthropic or bedrock), model, Bedrock region and inference profile ARN, output-token budget and model-specific request fields. Pure.
 */

import { z } from 'zod';

import { VCS_DEFAULTS } from '../defaults.js';

const COMMIT_MESSAGE_DEFAULTS = VCS_DEFAULTS.commitMessage;

/** Request body keys the Anthropic call always sets, so `requestFields` cannot. */
const ANTHROPIC_RESERVED_REQUEST_FIELDS = [
  'model',
  'max_tokens',
  'system',
  'messages',
] as const;

/** The region inside a Bedrock ARN (its fourth field). */
function arnRegion(arn: string): string | undefined {
  const region = arn.split(':')[3];
  return region ? region : undefined;
}

/**
 * Commit message generation configuration. Read at each commit (0.24.0
 * Design 10), so a config reload applies at the next commit.
 */
export const vcsCommitMessageConfigSchema = z
  .object({
    /** Whether AI-generated commit messages are enabled. */
    enabled: z
      .boolean()
      .default(COMMIT_MESSAGE_DEFAULTS.enabled)
      .describe(
        `Enable AI-generated commit messages. Default: ${String(COMMIT_MESSAGE_DEFAULTS.enabled)}.`,
      ),
    /** AI provider for commit message generation. */
    provider: z
      .string()
      .default(COMMIT_MESSAGE_DEFAULTS.provider)
      .describe(
        `AI provider for commit message generation: "anthropic" (the Anthropic Messages API, with apiKey) or "bedrock" (Amazon Bedrock Converse, through the AWS credential chain; apiKey is ignored). Default: "${COMMIT_MESSAGE_DEFAULTS.provider}".`,
      ),
    /** AI model for commit message generation. */
    model: z
      .string()
      .default(COMMIT_MESSAGE_DEFAULTS.model)
      .describe(
        `AI model for commit message generation. Any model the provider serves; for "bedrock", a Bedrock model id or system inference profile id (it contains a ".", e.g. "us.anthropic.claude-haiku-5-5") unless inferenceProfileArn is set. Default: "${COMMIT_MESSAGE_DEFAULTS.model}". A model the provider has retired (HTTP 404) is logged once per process; commit messages then fall back to the template.`,
      ),
    /** AWS region of the Bedrock endpoint (`bedrock` only). */
    region: z
      .string()
      .min(1)
      .optional()
      .describe(
        'AWS region of the Bedrock endpoint (provider "bedrock" only). Default: the region in inferenceProfileArn, else AWS_REGION, else AWS_DEFAULT_REGION, else the AWS profile\'s region, else (on EC2) the instance\'s region. Must agree with inferenceProfileArn when both are set.',
      ),
    /** Bedrock inference profile ARN sent as the model id (`bedrock` only). */
    inferenceProfileArn: z
      .string()
      .regex(/^arn:aws[\w-]*:bedrock:[a-z0-9-]+:\d{12}:/u, {
        error: 'vcs.commitMessage.inferenceProfileArn must be a Bedrock ARN',
      })
      .optional()
      .describe(
        'Bedrock inference profile ARN (provider "bedrock" only). When set, every request is sent to it instead of to model, so spend is metered by the profile\'s tags.',
      ),
    /** Output-token budget of one request. */
    maxTokens: z
      .number()
      .int()
      .positive()
      .optional()
      .describe(
        `Most output tokens one commit-message request may use, reasoning included (a reasoning model spends tokens before its text). Default: ${String(COMMIT_MESSAGE_DEFAULTS.maxTokens)}. The message is still cut to 100 characters.`,
      ),
    /** Model-specific request fields, sent as is. */
    requestFields: z
      .record(z.string(), z.unknown())
      .optional()
      .describe(
        'Model-specific request fields, sent as is: Bedrock Converse additionalModelRequestFields for "bedrock", merged into the request body for "anthropic" (where model, max_tokens, system and messages cannot be set). How a deployment sets thinking or reasoning effort, e.g. { "thinking": { "type": "disabled" } } for Claude Haiku 5.5 on Bedrock. Default: none.',
      ),
    /** API key for commit message provider. Supports env var substitution. */
    apiKey: z
      .string()
      .optional()
      .describe(
        'API key for commit message provider "anthropic". Supports env var substitution (e.g., "${ANTHROPIC_API_KEY}"). Ignored, with a warning, for "bedrock".',
      ),
  })
  .superRefine((value, ctx) => {
    if (value.provider === 'anthropic' && value.requestFields) {
      for (const key of ANTHROPIC_RESERVED_REQUEST_FIELDS) {
        if (key in value.requestFields) {
          ctx.addIssue({
            code: 'custom',
            path: ['requestFields', key],
            message: `vcs.commitMessage.requestFields cannot set "${key}": the watcher sends it to the Anthropic API`,
          });
        }
      }
    }
    const fromArn =
      value.inferenceProfileArn === undefined
        ? undefined
        : arnRegion(value.inferenceProfileArn);
    if (value.region && fromArn && value.region !== fromArn) {
      ctx.addIssue({
        code: 'custom',
        path: ['region'],
        message: `vcs.commitMessage.region "${value.region}" differs from the region of vcs.commitMessage.inferenceProfileArn ("${fromArn}")`,
      });
    }
  });

/** Commit message generation configuration. */
export type VcsCommitMessageConfig = z.infer<
  typeof vcsCommitMessageConfigSchema
>;
