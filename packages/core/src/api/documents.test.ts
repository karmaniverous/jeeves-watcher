/**
 * @module api/documents.test
 * Which bodies of `POST /documents/delete` are refused before anything is deleted.
 */

import { describe, expect, it } from 'vitest';

import { documentsDeleteRequestSchema } from './documents';

const source = 'app://chat/thread/1';
const condition = { key: 'user_id', match: { value: 'u1' } };

describe('documentsDeleteRequestSchema', () => {
  it.each([
    { filter: {} },
    { filter: { must: [], should: [], must_not: [] } },
    { filter: { must: [{}, { should: [] }] } },
    { filter: { min_should: { conditions: [] } } },
    { filter: { unknown: [condition] } },
  ])(
    'refuses a filter without a condition: %j',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A delete whose filter came out empty deletes every source document.',
      },
    },
    (body) => {
      expect(documentsDeleteRequestSchema.safeParse(body).success).toBe(false);
    },
  );

  it(
    'refuses references and a filter in one request',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A delete of one document, sent with a filter as well, deletes all that match the filter.',
      },
    },
    () => {
      const body = { sources: [source], filter: { must: [condition] } };
      expect(documentsDeleteRequestSchema.safeParse(body).success).toBe(false);
    },
  );
});
