/**
 * @module api/collectionEmbedding.test
 * The recorded collection embedding (Design 4): every field required, a positive whole size, and its place in `health.collection`.
 */

import { describe, expect, it } from 'vitest';

import { collectionEmbeddingSchema } from './collectionEmbedding';
import { watcherHealthSchema } from './monitoring';

const embedding = {
  provider: 'bedrock',
  model: 'cohere.embed-v4:0',
  dimensions: 1536,
};

describe('collectionEmbeddingSchema', () => {
  it('accepts a recorded embedding', () => {
    expect(collectionEmbeddingSchema.parse(embedding)).toEqual(embedding);
  });

  it.each([
    ['an empty provider', { ...embedding, provider: '' }],
    ['an empty model', { ...embedding, model: '' }],
    ['a zero size', { ...embedding, dimensions: 0 }],
    ['a fractional size', { ...embedding, dimensions: 1.5 }],
    ['a missing model', { provider: 'gemini', dimensions: 3072 }],
  ])('rejects %s', (_label, value) => {
    expect(collectionEmbeddingSchema.safeParse(value).success).toBe(false);
  });

  it('is an optional part of health.collection', () => {
    const collection = { name: 'docs', pointCount: 3, dimensions: 1536 };
    expect(watcherHealthSchema.parse({ collection }).collection).toEqual(
      collection,
    );
    expect(
      watcherHealthSchema.parse({ collection: { ...collection, embedding } })
        .collection?.embedding,
    ).toEqual(embedding);
  });
});
