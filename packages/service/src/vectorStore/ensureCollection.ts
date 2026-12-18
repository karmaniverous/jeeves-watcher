/**
 * @module vectorStore/ensureCollection
 * Creates the Qdrant collection when missing (Cosine, configured dimensions, the embedding recorded) or checks an existing one's embedding, then ensures its payload indexes. Called once at startup; network I/O only.
 */

import type {
  CollectionEmbedding,
  PayloadIndexConfig,
} from '@karmaniverous/jeeves-watcher-core';
import type { QdrantClient } from '@qdrant/js-client-rest';
import type pino from 'pino';

import {
  checkCollectionEmbedding,
  CollectionEmbeddingMismatchError,
} from './collectionEmbedding';
import { ensurePayloadIndexes } from './payloadIndexes';

/** Options for {@link ensureCollection}. */
export interface EnsureCollectionOptions {
  /** Collection name. */
  collectionName: string;
  /** Vector dimensions used when the collection is created. */
  dimensions: number;
  /**
   * The configured embedding: recorded on a new collection and checked
   * against an existing one (0.24.0 Design 4). Absent, neither happens.
   */
  embedding?: CollectionEmbedding;
  /** Configured `vectorStore.payloadIndexes`. */
  payloadIndexes?: readonly PayloadIndexConfig[];
  /** Optional logger for index creation and mismatch warnings. */
  logger?: pino.Logger;
}

/**
 * Ensure the collection exists (a new one records the embedding), check an
 * existing one's embedding, then create any missing payload indexes
 * (configured plus system `source`/`source_rule`). Never drops indexes.
 *
 * @param client - Qdrant client.
 * @param options - Collection and index options.
 * @throws CollectionEmbeddingMismatchError when the collection was built
 *   with another embedding; Error wrapping any Qdrant failure, naming the
 *   collection.
 */
export async function ensureCollection(
  client: QdrantClient,
  options: EnsureCollectionOptions,
): Promise<void> {
  const { collectionName, dimensions, embedding, payloadIndexes, logger } =
    options;
  try {
    const collections = await client.getCollections();
    const exists = collections.collections.some(
      (c) => c.name === collectionName,
    );
    if (!exists) {
      await client.createCollection(collectionName, {
        vectors: { size: dimensions, distance: 'Cosine' },
        ...(embedding ? { metadata: { embedding } } : {}),
      });
    } else if (embedding) {
      await checkCollectionEmbedding(client, collectionName, embedding, logger);
    }
    await ensurePayloadIndexes(client, collectionName, payloadIndexes, logger);
  } catch (error) {
    if (error instanceof CollectionEmbeddingMismatchError) throw error;
    throw new Error(
      `Failed to ensure collection "${collectionName}": ${String(error)}`,
      { cause: error },
    );
  }
}
