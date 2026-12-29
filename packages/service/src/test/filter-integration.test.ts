/**
 * @module test/filter-integration.test
 * That reads and writes of the vector store apply their filter, and that a read finds its next page, on a real Qdrant.
 */

import pino from 'pino';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { writeDocumentPayload } from '../processor/documentPayloadWrite';
import { FIELD_CHUNK_TEXT } from '../processor/payloadFields';
import { VectorStoreClient } from '../vectorStore';
import {
  dropCollection,
  ensureSettledCollection,
  qdrantAvailable,
  qdrantUrl,
  uniqueCollectionName,
} from './harness/qdrant';

const IDS = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000002',
] as const;
const VECTOR = [1, 0, 0];
const filter = { must: [{ key: 'user_id', match: { value: 'u1' } }] };

describe.skipIf(!qdrantAvailable())(
  'filters of the vector store (requires Qdrant)',
  {
    meta: {
      harm: 'access',
      catches:
        "A read leaves its filter out, so one user sees, counts or deletes another user's documents.",
    },
  },
  () => {
    const collectionName = uniqueCollectionName('filter');
    const store = new VectorStoreClient(
      { url: qdrantUrl(), collectionName },
      VECTOR.length,
      pino({ level: 'silent' }),
    );

    beforeAll(async () => {
      await ensureSettledCollection(store);
      await store.ensureTextIndex(FIELD_CHUNK_TEXT);
    });

    beforeEach(async () => {
      await store.upsert(
        IDS.map((id, i) => ({
          id,
          vector: VECTOR,
          payload: {
            user_id: `u${String(i + 1)}`,
            [FIELD_CHUNK_TEXT]: 'invoice',
          },
        })),
      );
    });

    afterAll(() => dropCollection(collectionName));

    it('counts, scrolls and searches only what the filter matches', async () => {
      const ids = (points: { id: string }[]) => points.map((p) => p.id);
      expect(await store.count()).toBe(2);
      const { points } = await store.scrollPage(filter);
      expect(await store.count(filter)).toBe(1);
      expect(ids(points)).toEqual([IDS[0]]);
      expect(ids(await store.search(VECTOR, 5, filter))).toEqual([IDS[0]]);
      expect(
        ids(await store.hybridSearch(VECTOR, 'invoice', 5, 0.5, filter)),
      ).toEqual([IDS[0]]);
    });

    it(
      'finds the next page',
      {
        meta: {
          harm: 'silent-failure',
          catches:
            'The store never reports a second page, so a delete by filter or a move to a new collection ends after the first and reports success.',
        },
      },
      async () => {
        const { nextCursor } = await store.scrollPage(undefined, 1);
        expect(nextCursor).toBeDefined();
      },
    );

    it.each([
      {
        fields: [{ source: 'app://one' }, { source: 'app://two' }],
        identity: { kind: 'source', ref: 'app://one', rule: 'r' } as const,
      },
      {
        fields: [{ file_path: 'c:/one.md' }, { file_path: 'c:/two.md' }],
        identity: { kind: 'file', filePath: 'c:/one.md' } as const,
      },
    ])(
      'changes the metadata of a $identity.kind document only on that document',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'A change to the metadata of one document sets or removes fields of every other.',
        },
      },
      async ({ fields, identity }) => {
        await Promise.all(
          IDS.map((id, i) => store.setPayload([id], fields[i])),
        );
        const written = await writeDocumentPayload(
          store,
          identity,
          {},
          { set: { note: identity.kind }, remove: ['user_id'] },
        );
        expect(written.by).toBe('filter');
        const [changed, other] = await Promise.all(
          IDS.map((id) => store.getPayload(id)),
        );
        expect(changed).toHaveProperty('note', identity.kind);
        expect(changed).not.toHaveProperty('user_id');
        expect(other).not.toHaveProperty('note');
        expect(other).toMatchObject({ ...fields[1], user_id: 'u2' });
      },
    );
  },
);
