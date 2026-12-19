/**
 * @module vectorStore/collectionEmbedding
 * The embedding a collection records in its Qdrant metadata (0.24.0 Design 4): what the config makes, what a collection holds, and the start check (refuse a mismatch, adopt an unmarked collection). Qdrant I/O.
 */

import {
  type CollectionEmbedding,
  collectionEmbeddingSchema,
} from '@karmaniverous/jeeves-watcher-core';
import type { QdrantClient } from '@qdrant/js-client-rest';
import type pino from 'pino';

import { normalizeBedrockModelId } from '../bedrock/modelId';
import type { EmbeddingConfig } from '../config/types';

/** The fix every refusal names. */
const FIX =
  'Set a new vectorStore.collectionName (the old collection stays until you delete it) and reindex, or restore the embedding settings the collection was built with.';

/** A start refused because the collection was built with another embedding. */
export class CollectionEmbeddingMismatchError extends Error {
  /** @param message - What differs, with the fix. */
  constructor(message: string) {
    super(message);
    this.name = 'CollectionEmbeddingMismatchError';
  }
}

/**
 * The embedding the config makes, as a collection records it: for
 * `bedrock`, the model without a cross-region prefix (a profile ARN is
 * never recorded).
 *
 * @param config - The embedding section.
 * @param dimensions - The provider's vector size.
 * @returns The embedding to record and compare.
 */
export function configuredEmbedding(
  config: Pick<EmbeddingConfig, 'provider' | 'model'>,
  dimensions: number,
): CollectionEmbedding {
  const model =
    config.provider === 'bedrock'
      ? normalizeBedrockModelId(config.model)
      : config.model;
  return { provider: config.provider, model, dimensions };
}

/** The collection's vector size from its params (0 when not a single vector). */
export function vectorSize(vectors: unknown): number {
  return typeof vectors === 'object' &&
    vectors !== null &&
    'size' in vectors &&
    typeof vectors.size === 'number'
    ? vectors.size
    : 0;
}

/** The `embedding` value of collection metadata, or `undefined` (absent or `null`). */
function embeddingValue(metadata: unknown): unknown {
  return typeof metadata === 'object' &&
    metadata !== null &&
    'embedding' in metadata &&
    metadata.embedding !== null
    ? metadata.embedding
    : undefined;
}

/**
 * The embedding a collection's metadata records, when it records a valid one.
 *
 * @param metadata - The collection's `config.metadata`.
 * @returns The recorded embedding, or `undefined`.
 */
export function recordedEmbedding(
  metadata: unknown,
): CollectionEmbedding | undefined {
  const parsed = collectionEmbeddingSchema.safeParse(embeddingValue(metadata));
  return parsed.success ? parsed.data : undefined;
}

/** What a collection holds, as the embedding check reads it. */
export interface CollectionEmbeddingState {
  /** Its vector size (0 when not a single vector). */
  size: number;
  /** The embedding it records, when it records a valid one. */
  recorded: CollectionEmbedding | undefined;
}

/**
 * Why a collection cannot be used with an embedding: a different vector
 * size, or a recorded provider or model that differs. Each reason names
 * both values and the fix.
 *
 * @param collectionName - The collection.
 * @param state - What it holds.
 * @param embedding - The configured embedding.
 * @returns The reason, or `undefined` when it can be used.
 */
export function embeddingMismatch(
  collectionName: string,
  state: CollectionEmbeddingState,
  embedding: CollectionEmbedding,
): string | undefined {
  if (state.size !== embedding.dimensions) {
    return `Collection "${collectionName}" holds vectors of ${String(state.size)} dimensions; the embedding config makes ${String(embedding.dimensions)}. ${FIX}`;
  }
  const { recorded } = state;
  if (
    recorded &&
    (recorded.provider !== embedding.provider ||
      recorded.model !== embedding.model)
  ) {
    return `Collection "${collectionName}" was built with ${recorded.provider} model "${recorded.model}"; the embedding config names ${embedding.provider} model "${embedding.model}". ${FIX}`;
  }
  return undefined;
}

/**
 * Check an existing collection against the configured embedding at start:
 * a different vector size, or a recorded provider or model that differs,
 * refuses the start; a collection with no record (built before 0.24.0) is
 * adopted by writing the record.
 *
 * @param client - Qdrant client.
 * @param collectionName - The collection.
 * @param embedding - The configured embedding.
 * @param logger - Logs an adoption, or a server that keeps no metadata.
 * @throws CollectionEmbeddingMismatchError on a mismatch.
 */
export async function checkCollectionEmbedding(
  client: QdrantClient,
  collectionName: string,
  embedding: CollectionEmbedding,
  logger?: pino.Logger,
): Promise<void> {
  const info = await client.getCollection(collectionName);
  const recorded = recordedEmbedding(info.config.metadata);
  const mismatch = embeddingMismatch(
    collectionName,
    { size: vectorSize(info.config.params.vectors), recorded },
    embedding,
  );
  if (mismatch !== undefined) {
    throw new CollectionEmbeddingMismatchError(mismatch);
  }
  if (recorded) return;
  if (embeddingValue(info.config.metadata) !== undefined) {
    logger?.warn(
      { collection: collectionName },
      'The collection records an embedding that cannot be read; replacing it with the configured one',
    );
  }
  await client.updateCollection(collectionName, { metadata: { embedding } });
  const after = await client.getCollection(collectionName);
  if (recordedEmbedding(after.config.metadata)) {
    logger?.info(
      { collection: collectionName, embedding },
      'Recorded the configured embedding on an existing collection',
    );
  } else {
    logger?.warn(
      { collection: collectionName },
      'The vector store keeps no collection metadata, so the collection embedding check is skipped',
    );
  }
}
