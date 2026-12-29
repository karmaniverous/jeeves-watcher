import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { pointId } from '../pointId';
import { qdrantAvailable } from './harness/qdrant';
import { type ServiceHarness, startServiceHarness } from './harness/service';
import {
  startStubSourceServer,
  type StubSourceServer,
} from './harness/stubSource';

const RULE = 'chat-thread';
const A = 'app://chat/thread/a';
const B = 'app://chat/thread/b';
const FILE = 'c:/docs/readme.md';
const LEGACY = 'c:/docs/legacy.md';

const thread = (userId: string, text: string) => ({
  body: { userId, streaks: [{ msgs: [{ role: 'user', text }] }] },
});

describe.skipIf(!qdrantAvailable())(
  'Service integration: source document endpoints (requires Qdrant)',
  () => {
    let stub: StubSourceServer;
    let harness: ServiceHarness;

    beforeAll(async () => {
      stub = await startStubSourceServer({
        '/threads/chat/thread/a': thread('u1', 'alpha message'),
        '/threads/chat/thread/b': thread('u2', 'bravo message'),
        // Several chunks at the harness chunk size (1000).
        '/threads/chat/thread/long': thread(
          'u3',
          Array.from({ length: 400 }, (_, i) => `word${String(i)}`).join(' '),
        ),
        '/threads/chat/thread/gone': thread('u1', 'soon gone'),
      });
      harness = await startServiceHarness({
        label: 'documents',
        config: {
          sources: {
            app: {
              url: `${stub.url}/threads/{id}`,
              timeoutMs: 5000,
              concurrency: 2,
            },
          },
          inferenceRules: [
            {
              name: RULE,
              description: 'Chat thread',
              match: { type: 'object', required: ['source', 'json'] },
              schema: [
                {
                  type: 'object',
                  properties: {
                    user_id: { type: 'string', set: '{{json.userId}}' },
                    priority: { type: 'integer' },
                  },
                },
              ],
              template:
                '{{#each streaks}}{{#each msgs}}- {{role}}: {{text}}\n{{/each}}{{/each}}',
            },
          ],
        },
      });
      // File points that no /documents/delete request may ever remove; the
      // legacy one carries a rule-written `source` equal to a real reference.
      await harness.vectorStore.upsert([
        {
          id: pointId(FILE, 0),
          vector: Array.from({ length: 16 }, () => 0.25),
          payload: { file_path: FILE, chunk_text: 'file', user_id: 'u1' },
        },
        {
          id: pointId(LEGACY, 0),
          vector: Array.from({ length: 16 }, () => 0.5),
          payload: {
            file_path: LEGACY,
            chunk_text: 'legacy',
            user_id: 'u1',
            source: B,
            source_rule: RULE,
          },
        },
      ]);
    });

    afterAll(async () => {
      await harness.close();
      await stub.close();
    });

    const post = async (url: string, payload: object) => {
      const res = await harness.app.inject({ method: 'POST', url, payload });
      return { status: res.statusCode, body: res.json<unknown>() };
    };
    const bySource = (ref: string) => ({
      must: [{ key: 'source', match: { value: ref } }],
    });

    it.each([
      ['{}', {}],
      ['{ must: [] }', { must: [] }],
      ['all clauses empty', { must: [], should: [], must_not: [] }],
    ])(
      'delete with a condition-free filter %s → 400',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'A delete with an empty filter removes every source document.',
        },
      },
      async (_l, filter) => {
        // Its own source document: no reliance on earlier tests' leftovers.
        await post('/documents?wait=true', {
          documents: [{ source: A, rule: RULE }],
        });
        const before = await harness.vectorStore.count();
        const res = await post('/documents/delete', { filter });
        expect(res).toMatchObject({
          status: 400,
          body: { code: 'FST_ERR_VALIDATION' },
        });
        expect(await harness.vectorStore.count()).toBe(before);
        expect(await harness.vectorStore.count(bySource(A))).not.toBe(0);
        await post('/documents/delete', { sources: [A] }); // Leave A unindexed.
      },
    );
  },
);
