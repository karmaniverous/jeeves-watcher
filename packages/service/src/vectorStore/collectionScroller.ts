/**
 * @module vectorStore/collectionScroller
 * Read-only scrolling of another collection on the configured Qdrant, on a client of its own: the restarted process reads the source documents of the collection it left (0.24.0 Design 10). Qdrant I/O.
 */

import { QdrantClient } from '@qdrant/js-client-rest';

import type { VectorStoreConfig } from '../config/types';
import { scrollPage } from './scroll';
import type { VectorStore } from './types';

/**
 * A Qdrant client of its own for reads outside the app's vector store (no
 * compatibility check, as the app's own clients).
 *
 * @param config - The vector-store section (URL and key).
 * @returns The client.
 */
export function standaloneQdrantClient(
  config: Pick<VectorStoreConfig, 'url' | 'apiKey'>,
): QdrantClient {
  return new QdrantClient({
    url: config.url,
    ...(config.apiKey === undefined ? {} : { apiKey: config.apiKey }),
    checkCompatibility: false,
  });
}

/**
 * A scroller over a named collection.
 *
 * @param config - The vector-store section (URL and key).
 * @param collectionName - The collection to read.
 * @returns `scrollPage` over that collection.
 */
export function collectionScroller(
  config: Pick<VectorStoreConfig, 'url' | 'apiKey'>,
  collectionName: string,
): Pick<VectorStore, 'scrollPage'> {
  const client = standaloneQdrantClient(config);
  return {
    scrollPage: (filter, limit, offset, fields) =>
      scrollPage(client, collectionName, filter, limit, offset, fields),
  };
}
