/**
 * @module vectorStore/readCollectionEmbedding
 * Read, without changing anything, what the collection a vector-store config names holds: its vector size and recorded embedding, or that it does not exist. Used by the config reload's embedding check (0.24.0 Design 10). Qdrant I/O on a client of its own.
 */

import { QdrantClient } from '@qdrant/js-client-rest';

import type { VectorStoreConfig } from '../config/types';
import {
  type CollectionEmbeddingState,
  recordedEmbedding,
  vectorSize,
} from './collectionEmbedding';

/**
 * What the named collection holds.
 *
 * @param config - The vector-store section (URL, key, collection).
 * @returns Its size and record, or `undefined` when it does not exist.
 * @throws When Qdrant cannot be read.
 */
export async function readCollectionEmbedding(
  config: Pick<VectorStoreConfig, 'url' | 'apiKey' | 'collectionName'>,
): Promise<CollectionEmbeddingState | undefined> {
  const client = new QdrantClient({
    url: config.url,
    ...(config.apiKey === undefined ? {} : { apiKey: config.apiKey }),
    checkCompatibility: false,
  });
  const { collections } = await client.getCollections();
  if (!collections.some((c) => c.name === config.collectionName)) {
    return undefined;
  }
  const info = await client.getCollection(config.collectionName);
  return {
    size: vectorSize(info.config.params.vectors),
    recorded: recordedEmbedding(info.config.metadata),
  };
}
