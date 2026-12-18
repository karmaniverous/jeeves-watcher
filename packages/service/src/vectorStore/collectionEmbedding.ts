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

/** Whether collection metadata holds an `embedding` key at all. */
function hasEmbeddingKey(metadata: unknown): boolean {
  return (
    typeof metadata === 'object' &&
    metadata !== null &&
    'embedding' in metadata &&
    metadata.embedding != null
  );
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
  const value =
    typeof metadata === 'object' && metadata !== null && 'embedding' in metadata
      ? metadata.embedding
      : undefined;
  const parsed = collectionEmbeddingSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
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
  const size = vectorSize(info.config.params.vectors);
  if (size !== embedding.dimensions) {
    throw new CollectionEmbeddingMismatchError(
      `Collection "${collectionName}" holds vectors of ${String(size)} dimensions; the embedding config makes ${String(embedding.dimensions)}. ${FIX}`,
    );
  }
  const recorded = recordedEmbedding(info.config.metadata);
  if (recorded) {
    if (
      recorded.provider !== embedding.provider ||
      recorded.model !== embedding.model
    ) {
      throw new CollectionEmbeddingMismatchError(
        `Collection "${collectionName}" was built with ${recorded.provider} model "${recorded.model}"; the embedding config names ${embedding.provider} model "${embedding.model}". ${FIX}`,
      );
    }
    return;
  }
  if (hasEmbeddingKey(info.config.metadata)) {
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
