/**
 * @module schemas/services
 * Service configuration schemas: embedding and vector store.
 */

import { z } from 'zod';

import { BEDROCK_EMBEDDING_DEFAULTS, EMBEDDING_DEFAULTS } from '../defaults.js';
import { payloadIndexesSchema } from './payloadIndexes.js';

/**
 * Embedding model configuration.
 */
export const embeddingConfigSchema = z.object({
  /** The embedding model provider. */
  provider: z
    .string()
    .default('gemini')
    .describe(
      'Embedding provider name: "gemini" or "bedrock" (Amazon Bedrock, through the AWS credential chain). Default: "gemini".',
    ),
  /** The embedding model name. */
  model: z
    .string()
    .default(EMBEDDING_DEFAULTS.model)
    .describe(
      `Embedding model identifier for the provider: for "bedrock", a Bedrock model id or system inference profile id (e.g. "cohere.embed-v4:0", "us.cohere.embed-v4:0"), which must be set. Recorded on the collection. Default: "${EMBEDDING_DEFAULTS.model}".`,
    ),
  /** Longest chunk, in characters. */
  chunkSize: z
    .number()
    .optional()
    .describe('Maximum chunk size in characters for text splitting.'),
  /** Characters a chunk repeats from the end of the one before it. */
  chunkOverlap: z
    .number()
    .optional()
    .describe('Character overlap between consecutive chunks.'),
  /** Embedding vector dimensions. */
  dimensions: z
    .number()
    .optional()
    .describe(
      `Embedding vector dimensions (must match model output). Default: ${String(EMBEDDING_DEFAULTS.dimensions)}; ${String(BEDROCK_EMBEDDING_DEFAULTS.dimensions)} for provider "bedrock".`,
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
      error: 'embedding.inferenceProfileArn must be a Bedrock ARN',
    })
    .optional()
    .describe(
      'Bedrock inference profile ARN (provider "bedrock" only). When set, every request is sent to it instead of to model, so spend is metered by the profile\'s tags; model still names the model recorded on the collection.',
    ),
  /** Request and response shape the Bedrock model speaks (`bedrock` only). */
  format: z
    .enum(['cohere'])
    .optional()
    .describe(
      'Request and response shape of the Bedrock embedding model (provider "bedrock" only). "cohere": Cohere Embed v4. Default: "cohere" when model contains "cohere.embed"; otherwise required.',
    ),
  /** Texts per Bedrock request (`bedrock` only). */
  batchSize: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      `Most texts sent in one Bedrock request (provider "bedrock" only); a larger call is sent as several requests in order. Default: ${String(BEDROCK_EMBEDDING_DEFAULTS.batchSize)}, Cohere Embed v4's limit.`,
    ),
  /** API key for the embedding provider. */
  apiKey: z
    .string()
    .optional()
    .describe(
      'API key for embedding provider (supports ${ENV_VAR} substitution).',
    ),
  /** Maximum embeddings (items: texts embedded) per minute. */
  rateLimitPerMinute: z
    .number()
    .optional()
    .describe(
      `Maximum embeddings (items: texts embedded, not HTTP requests) per minute, shared by every caller; no 60 s span holds more, and a larger batch is split. Set a little under the provider's per-minute embedding quota. 0 disables the limit. Changes apply on reload without a restart. Default: ${String(EMBEDDING_DEFAULTS.rateLimitPerMinute)}.`,
    ),
  /** Maximum input tokens embedded per minute (estimated, then calibrated). */
  tokensPerMinute: z
    .number()
    .int()
    .positive()
    .optional()
    .describe(
      "Maximum input tokens embedded per minute, shared by every caller; no 60 s span holds more, and a larger batch is split. A request's tokens are estimated at 4 characters a token, then replaced by the count the provider reports (Bedrock). Set a little under this instance's share of the provider's tokens-per-minute quota. Changes apply on reload without a restart. Default: unset (no token limit).",
    ),
  /** Maximum concurrent embedding requests. */
  concurrency: z
    .number()
    .optional()
    .describe(
      'Maximum concurrent embedding requests (files and source documents in flight at once). Changes apply on reload without a restart.',
    ),
  /** URL POSTed when embedding health changes state (unsigned body). */
  alertUrl: z
    .url()
    .optional()
    .describe(
      'URL that receives a POST when embedding health turns failing (embedding_failed) or recovers (embedding_recovered). The body is unsigned and sent without credentials: use a private endpoint. Read at each transition.',
    ),
});

/** Embedding model configuration: provider, model, chunking, dimensions, rate limits, and API key. */
export type EmbeddingConfig = z.infer<typeof embeddingConfigSchema>;

/**
 * Vector store configuration for Qdrant.
 */
export const vectorStoreConfigSchema = z.object({
  /** Qdrant server URL. */
  url: z
    .string()
    .describe('Qdrant server URL (e.g., "http://localhost:6333").'),
  /** Qdrant collection name. */
  collectionName: z
    .string()
    .describe('Qdrant collection name for vector storage.'),
  /** Qdrant API key. */
  apiKey: z
    .string()
    .optional()
    .describe(
      'Qdrant API key for authentication (supports ${ENV_VAR} substitution).',
    ),
  /** Payload indexes created at startup when missing (never dropped). */
  payloadIndexes: payloadIndexesSchema
    .optional()
    .describe(
      'Qdrant payload indexes created at startup when missing (never dropped). Each field at most once; source and source_rule are always indexed and cannot be listed. Default: none.',
    ),
});

/** Qdrant vector store connection configuration: server URL, collection name, and optional API key. */
export type VectorStoreConfig = z.infer<typeof vectorStoreConfigSchema>;
