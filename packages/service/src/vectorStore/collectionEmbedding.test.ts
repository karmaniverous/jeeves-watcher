import type { QdrantClient } from '@qdrant/js-client-rest';
import type pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import {
  checkCollectionEmbedding,
  CollectionEmbeddingMismatchError,
} from './collectionEmbedding';
import { ensureCollection } from './ensureCollection';

const bedrock = {
  provider: 'bedrock',
  model: 'cohere.embed-v4:0',
  dimensions: 1536,
};

/** A collection-info answer. */
function info(size: number, metadata?: unknown) {
  return {
    config: {
      params: { vectors: { size } },
      ...(metadata === undefined ? {} : { metadata }),
    },
  };
}

/** A Qdrant client answering `getCollection` with `answers`, in turn. */
function makeClient(...answers: unknown[]) {
  const getCollection = vi.fn();
  for (const answer of answers) getCollection.mockResolvedValueOnce(answer);
  const updateCollection = vi.fn().mockResolvedValue(true);
  return {
    client: stub<QdrantClient>({ getCollection, updateCollection }),
    getCollection,
    updateCollection,
  };
}

/** A logger recording info and warn calls. */
function makeLogger() {
  const logger = { info: vi.fn(), warn: vi.fn() };
  return { logger, log: stub<pino.Logger>(logger) };
}

describe('ensureCollection', () => {
  it(
    'refuses a collection built with another model',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The service starts on a collection of another model of the same size, and searches return nonsense.',
      },
    },
    async () => {
      const { client } = makeClient(
        info(1536, { embedding: { ...bedrock, model: 'other' } }),
      );
      client.getCollections = () =>
        Promise.resolve({ collections: [{ name: 'docs' }] });
      await expect(
        ensureCollection(client, {
          collectionName: 'docs',
          dimensions: 1536,
          embedding: bedrock,
        }),
      ).rejects.toBeInstanceOf(CollectionEmbeddingMismatchError);
    },
  );
});

describe('checkCollectionEmbedding', () => {
  it(
    'adopts a collection with no record',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'A collection made by an older release, which records no model, is refused after an update.',
      },
    },
    async () => {
      const { client, updateCollection } = makeClient(
        info(1536),
        info(1536, { embedding: bedrock }),
      );
      const { logger, log } = makeLogger();
      await checkCollectionEmbedding(client, 'docs', bedrock, log);
      expect(updateCollection).toHaveBeenCalledWith('docs', {
        metadata: { embedding: bedrock },
      });
      expect(logger.info).toHaveBeenCalledTimes(1);
      expect(logger.warn).not.toHaveBeenCalled();
    },
  );
});
