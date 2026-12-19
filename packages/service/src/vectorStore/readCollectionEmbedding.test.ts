/**
 * @module vectorStore/readCollectionEmbedding.test
 * Reading the collection a vector-store config names, changing nothing: absent, present with its size and record, and a Qdrant error passed on. Mocks the Qdrant client.
 */

import { QdrantClient } from '@qdrant/js-client-rest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { readCollectionEmbedding } from './readCollectionEmbedding';

const { getCollections, getCollection } = vi.hoisted(() => ({
  getCollections: vi.fn(),
  getCollection: vi.fn(),
}));

vi.mock('@qdrant/js-client-rest', () => ({
  QdrantClient: vi.fn(function () {
    return { getCollections, getCollection };
  }),
}));

const CONFIG = { url: 'http://q:6333', collectionName: 'c', apiKey: 'k' };

describe('readCollectionEmbedding', () => {
  beforeEach(() => {
    getCollections.mockReset();
    getCollection.mockReset();
    vi.mocked(QdrantClient).mockClear();
  });

  it('returns undefined when the collection does not exist', async () => {
    getCollections.mockResolvedValue({ collections: [{ name: 'other' }] });
    expect(await readCollectionEmbedding(CONFIG)).toBeUndefined();
    expect(getCollection).not.toHaveBeenCalled();
    expect(QdrantClient).toHaveBeenCalledWith({
      url: 'http://q:6333',
      apiKey: 'k',
      checkCompatibility: false,
    });
  });

  it('returns the size and the recorded embedding', async () => {
    const embedding = { provider: 'gemini', model: 'g', dimensions: 3 };
    getCollections.mockResolvedValue({ collections: [{ name: 'c' }] });
    getCollection.mockResolvedValue({
      config: { params: { vectors: { size: 3 } }, metadata: { embedding } },
    });
    expect(
      await readCollectionEmbedding({ url: 'http://q', collectionName: 'c' }),
    ).toEqual({ size: 3, recorded: embedding });
    expect(QdrantClient).toHaveBeenCalledWith({
      url: 'http://q',
      checkCompatibility: false,
    });
  });

  it('passes a Qdrant error on', async () => {
    getCollections.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(readCollectionEmbedding(CONFIG)).rejects.toThrow(
      'ECONNREFUSED',
    );
  });
});
