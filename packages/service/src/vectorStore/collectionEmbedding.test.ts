/**
 * @module vectorStore/collectionEmbedding.test
 * The collection's recorded embedding (Design 4): what the config records, reading a record, and the start check (size and model refusals, adoption, a store that keeps no metadata).
 */

import type { QdrantClient } from '@qdrant/js-client-rest';
import type pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import {
  checkCollectionEmbedding,
  CollectionEmbeddingMismatchError,
  configuredEmbedding,
  recordedEmbedding,
  vectorSize,
} from './collectionEmbedding';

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
    client: { getCollection, updateCollection } as unknown as QdrantClient,
    getCollection,
    updateCollection,
  };
}

/** A logger recording info and warn calls. */
function makeLogger() {
  const logger = { info: vi.fn(), warn: vi.fn() };
  return { logger, log: logger as unknown as pino.Logger };
}

describe('configuredEmbedding', () => {
  it('drops a bedrock cross-region prefix', () => {
    expect(
      configuredEmbedding(
        { provider: 'bedrock', model: 'us.cohere.embed-v4:0' },
        1536,
      ),
    ).toEqual(bedrock);
  });

  it('keeps other providers’ models as they are', () => {
    expect(
      configuredEmbedding({ provider: 'gemini', model: 'a.b.c' }, 3072),
    ).toEqual({ provider: 'gemini', model: 'a.b.c', dimensions: 3072 });
  });
});

describe('vectorSize and recordedEmbedding', () => {
  it('reads a single vector size, else 0', () => {
    expect(vectorSize({ size: 8 })).toBe(8);
    expect(vectorSize({ named: { size: 8 } })).toBe(0);
    expect(vectorSize(undefined)).toBe(0);
    expect(vectorSize({ size: '8' })).toBe(0);
  });

  it('reads a valid record only', () => {
    expect(recordedEmbedding({ embedding: bedrock, other: 1 })).toEqual(
      bedrock,
    );
    expect(recordedEmbedding({ embedding: { provider: 'x' } })).toBeUndefined();
    expect(recordedEmbedding({})).toBeUndefined();
    expect(recordedEmbedding(null)).toBeUndefined();
  });
});

describe('checkCollectionEmbedding', () => {
  it('passes a matching record without writing', async () => {
    const { client, updateCollection } = makeClient(
      info(1536, { embedding: bedrock }),
    );
    await checkCollectionEmbedding(client, 'docs', bedrock);
    expect(updateCollection).not.toHaveBeenCalled();
  });

  it('refuses another vector size, naming both sizes and the fix', async () => {
    const { client } = makeClient(info(3072, { embedding: bedrock }));
    const error = await checkCollectionEmbedding(client, 'docs', bedrock).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(CollectionEmbeddingMismatchError);
    expect((error as Error).message).toBe(
      'Collection "docs" holds vectors of 3072 dimensions; the embedding config makes 1536. Set a new vectorStore.collectionName (the old collection stays until you delete it) and reindex, or restore the embedding settings the collection was built with.',
    );
  });

  it.each([
    ['provider', { ...bedrock, provider: 'gemini' }],
    ['model', { ...bedrock, model: 'cohere.embed-v5:0' }],
  ])('refuses a recorded %s that differs', async (_label, recorded) => {
    const { client } = makeClient(info(1536, { embedding: recorded }));
    await expect(
      checkCollectionEmbedding(client, 'docs', bedrock),
    ).rejects.toThrow(
      `Collection "docs" was built with ${recorded.provider} model "${recorded.model}"; the embedding config names bedrock model "cohere.embed-v4:0".`,
    );
  });

  it('adopts a collection with no record', async () => {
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
  });

  it('warns before replacing a record it cannot read', async () => {
    const { client, updateCollection } = makeClient(
      info(1536, { embedding: { provider: 'bedrock' } }),
      info(1536, { embedding: bedrock }),
    );
    const { logger, log } = makeLogger();
    await checkCollectionEmbedding(client, 'docs', bedrock, log);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0][1]).toContain('cannot be read');
    expect(updateCollection).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('does not warn about a null record (Qdrant removes keys set to null)', async () => {
    const { client } = makeClient(
      info(1536, { embedding: null }),
      info(1536, { embedding: bedrock }),
    );
    const { logger, log } = makeLogger();
    await checkCollectionEmbedding(client, 'docs', bedrock, log);
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('warns when the store keeps no metadata', async () => {
    const { client } = makeClient(info(1536), info(1536));
    const { logger, log } = makeLogger();
    await checkCollectionEmbedding(client, 'docs', bedrock, log);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('runs without a logger', async () => {
    const { client } = makeClient(info(1536), info(1536));
    await expect(
      checkCollectionEmbedding(client, 'docs', bedrock),
    ).resolves.toBeUndefined();
  });
});
