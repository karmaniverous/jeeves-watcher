/**
 * @module embedding/bedrockProvider
 * Amazon Bedrock embedding provider (0.24.0 Design 2): `InvokeModel` through the shared client factory, requests of at most `batchSize` texts sent in order, a probe embedding at start. Network I/O.
 */

import {
  type BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import type pino from 'pino';

import {
  clientRegion,
  createBedrockClient,
  resolveBedrockRegion,
} from '../bedrock/client';
import { BedrockCallError, classifyBedrockError } from '../bedrock/errors';
import {
  BEDROCK_EMBEDDING_DEFAULTS,
  EMBEDDING_DEFAULTS,
} from '../config/defaults';
import type { EmbeddingConfig } from '../config/types';
import { getLogger, type MinimalLogger } from '../util/logger';
import { normalizeError } from '../util/normalizeError';
import { NETWORK_RETRY_POLICY, retry } from '../util/retry';
import {
  type BedrockEmbeddingFormat,
  resolveBedrockFormat,
} from './bedrockFormats';
import {
  EmbeddingRateLimitError,
  EmbeddingUnavailableError,
} from './rateLimitError';
import type { EmbeddingProvider, EmbedInputType, EmbedOptions } from './types';

/** Per-request timeout of an embedding request (Design 1). */
export const BEDROCK_EMBEDDING_TIMEOUT_MS = 60_000;

/** The text of the probe embedding at start. */
const PROBE_TEXT = 'jeeves-watcher embedding check';

/** What one request needs, fixed for the provider's life. */
interface BedrockRequestContext {
  client: BedrockRuntimeClient;
  modelId: string;
  format: BedrockEmbeddingFormat;
  dimensions: number;
}

/**
 * Send one `InvokeModel` request and return its vectors. A rate limit is an
 * `EmbeddingRateLimitError` (no `Retry-After`: the limiter's back-off
 * applies); every other failure is a `BedrockCallError`.
 */
async function invoke(
  context: BedrockRequestContext,
  texts: string[],
  inputType: EmbedInputType,
): Promise<number[][]> {
  let output;
  try {
    output = await context.client.send(
      new InvokeModelCommand({
        modelId: context.modelId,
        contentType: 'application/json',
        accept: 'application/json',
        body: JSON.stringify(
          context.format.request(texts, inputType, context.dimensions),
        ),
      }),
    );
  } catch (error) {
    const failure = classifyBedrockError(error);
    if (failure.kind === 'rate_limited') {
      throw new EmbeddingRateLimitError(`Bedrock ${failure.message}`);
    }
    throw new BedrockCallError(failure, error);
  }
  const body: unknown = JSON.parse(new TextDecoder().decode(output.body));
  const vectors = context.format.vectors(body);
  if (vectors.length !== texts.length) {
    throw new Error(
      `Bedrock embedding returned ${String(vectors.length)} vectors for ${String(texts.length)} texts`,
    );
  }
  for (const vector of vectors) {
    if (vector.length !== context.dimensions) {
      throw new Error(
        `Bedrock embedding returned invalid dimensions: expected ${String(context.dimensions)}, got ${String(vector.length)}`,
      );
    }
  }
  return vectors;
}

/** Whether a provider-internal retry may resend the request. */
function isRetryable(error: unknown): boolean {
  if (error instanceof EmbeddingRateLimitError) return false;
  if (error instanceof EmbeddingUnavailableError) return false;
  return error instanceof BedrockCallError && error.kind === 'transient';
}

/**
 * The probe at start: one text, checked for size. A transient failure only
 * warns (the per-call size check still catches a wrong size later); any
 * other failure fails the start, naming the model.
 */
async function probe(
  context: BedrockRequestContext,
  model: string,
  log: MinimalLogger,
): Promise<void> {
  if (!(await clientRegion(context.client))) {
    throw new Error(
      'Bedrock embedding provider has no AWS region: set embedding.region, embedding.inferenceProfileArn or AWS_REGION',
    );
  }
  try {
    await invoke(context, [PROBE_TEXT], 'document');
  } catch (error) {
    if (
      error instanceof EmbeddingRateLimitError ||
      (error instanceof BedrockCallError && error.kind === 'transient')
    ) {
      log.warn(
        { provider: 'bedrock', model, err: normalizeError(error) },
        'Bedrock embedding check at start failed for a transient reason; continuing',
      );
      return;
    }
    throw new Error(
      `Bedrock embedding check failed for model "${model}": ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

/**
 * Create the Bedrock embedding provider. Requests go to
 * `inferenceProfileArn` when set, else to `model`; texts are sent in
 * requests of at most `batchSize`, in order, each retried on a transient
 * failure after the limiter's `beforeRetry`.
 *
 * @param config - The embedding configuration.
 * @param logger - Optional pino logger.
 * @returns A Bedrock {@link EmbeddingProvider} with a start probe (`init`).
 * @throws When `model` is left at the Gemini default, the format is
 *   unknown, or `region` and the profile ARN disagree.
 */
export function createBedrockProvider(
  config: EmbeddingConfig,
  logger?: pino.Logger,
): EmbeddingProvider {
  const log = getLogger(logger);
  if (config.model === EMBEDDING_DEFAULTS.model) {
    throw new Error(
      'Bedrock embedding provider requires config.embedding.model (a Bedrock model or profile id)',
    );
  }
  const format = resolveBedrockFormat(config);
  const region = resolveBedrockRegion(config, 'embedding');
  if (config.apiKey) {
    log.warn(
      { provider: 'bedrock' },
      'embedding.apiKey is ignored by the bedrock provider (AWS credentials come from the credential chain)',
    );
  }
  const { model } = config;
  const dimensions = config.dimensions ?? BEDROCK_EMBEDDING_DEFAULTS.dimensions;
  const batchSize = config.batchSize ?? BEDROCK_EMBEDDING_DEFAULTS.batchSize;
  const context: BedrockRequestContext = {
    client: createBedrockClient({
      region,
      requestTimeoutMs: BEDROCK_EMBEDDING_TIMEOUT_MS,
    }),
    modelId: config.inferenceProfileArn ?? model,
    format,
    dimensions,
  };

  /** One request, retried on transient failures. */
  const request = (
    texts: string[],
    inputType: EmbedInputType,
    options: EmbedOptions,
  ) =>
    retry(
      async (attempt) => {
        if (attempt > 1) await options.beforeRetry?.();
        return invoke(context, texts, inputType);
      },
      {
        ...NETWORK_RETRY_POLICY,
        shouldRetry: isRetryable,
        onRetry: ({ attempt, delayMs, error }) => {
          log.warn(
            {
              attempt,
              delayMs,
              provider: 'bedrock',
              model,
              err: normalizeError(error),
            },
            'Embedding call failed; will retry',
          );
        },
      },
    );

  return {
    dimensions,
    init: () => probe(context, model, log),
    async embed(texts, options = {}) {
      const inputType = options.inputType ?? 'document';
      const vectors: number[][] = [];
      for (let start = 0; start < texts.length; start += batchSize) {
        const slice = texts.slice(start, start + batchSize);
        vectors.push(...(await request(slice, inputType, options)));
      }
      return vectors;
    },
  };
}
