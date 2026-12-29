import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { qdrantAvailable } from './harness/qdrant';
import {
  HARNESS_DIMENSIONS,
  type ServiceHarness,
  startServiceHarness,
} from './harness/service';
import {
  startStubSourceServer,
  type StubSourceServer,
} from './harness/stubSource';

const RULE = 'chat-thread';
const REF = 'app://chat/thread/life';
const PATH = '/threads/chat/thread/life';

/** A thread record; `topic` is metadata only (not rendered). */
const record = (msgs: string[], topic = 'billing') => ({
  body: { userId: 'u1', topic, msgs: msgs.map((text) => ({ text })) },
});

describe.skipIf(!qdrantAvailable())(
  'Service integration: source document lifecycle (requires Qdrant)',
  () => {
    let stub: StubSourceServer;
    let harness: ServiceHarness;

    beforeAll(async () => {
      stub = await startStubSourceServer({
        [PATH]: record(['hello']),
      });
      harness = await startServiceHarness({
        label: 'lifecycle',
        config: {
          embedding: {
            provider: 'mock',
            model: 'mock',
            dimensions: HARNESS_DIMENSIONS,
            chunkSize: 200,
            chunkOverlap: 0,
            concurrency: 1,
            rateLimitPerMinute: 100000,
          },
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
                    topic: { type: 'string', set: '{{json.topic}}' },
                  },
                },
              ],
              template: '{{#each msgs}}{{text}}\n\n{{/each}}',
            },
          ],
        },
      });
    });

    afterAll(async () => {
      await harness.close();
      await stub.close();
    });

    const post = async (url: string, payload: object) => {
      const res = await harness.app.inject({ method: 'POST', url, payload });
      return { status: res.statusCode, body: res.json<unknown>() };
    };
    const notifyWait = async (ref: string) =>
      (
        await post('/documents?wait=true', {
          documents: [{ source: ref, rule: RULE }],
        })
      ).body;
    const retrievals = (path: string) =>
      stub.requests.filter((r) => r.path === path).length;

    it(
      're-notifying an unchanged record is unchanged with zero embedding calls',
      {
        meta: {
          harm: 'money',
          catches:
            'A source that repeats its notifications has every document embedded again.',
        },
      },
      async () => {
        await notifyWait(REF);
        const before = harness.embeddings.calls;
        const fetched = retrievals(PATH);
        expect(await notifyWait(REF)).toEqual({
          results: [
            { source: REF, status: 'unchanged', matched_rules: [RULE] },
          ],
        });
        expect(retrievals(PATH)).toBe(fetched + 1);
        expect(harness.embeddings.calls).toBe(before);
      },
    );
  },
);
