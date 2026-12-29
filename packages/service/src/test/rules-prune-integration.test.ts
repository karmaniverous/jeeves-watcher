import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { pointId, sourcePointId } from '../pointId';
import { normalizeSlashes } from '../util/normalizeSlashes';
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
import { waitFor } from './waitFor';

const RULE = 'chat-thread';
const REF = 'app://chat/thread/r';
const PATH = '/threads/chat/thread/r';

/** Schema properties that try to hijack identity fields. */
const hijack = {
  file_path: { type: 'string', set: 'hijacked' },
  source: { type: 'string', set: 'hijacked' },
  total_chunks: { type: 'integer', set: '99' },
};

describe.skipIf(!qdrantAvailable())(
  'Service integration: reserved fields, rules reindex and prune (requires Qdrant)',
  () => {
    let stub: StubSourceServer;
    let harness: ServiceHarness;
    let watchDir: string;
    let file: string;

    beforeAll(async () => {
      watchDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-it-watch-'));
      file = join(watchDir, 'notes.txt');
      await writeFile(file, 'Reference notes on billing addresses.', 'utf8');
      stub = await startStubSourceServer({
        [PATH]: { body: { userId: 'u1', text: 'thread text' } },
      });
      harness = await startServiceHarness({
        label: 'rules_prune',
        config: {
          watch: { paths: [join(watchDir, '**/*')], ignored: [] },
          api: { cacheTtlMs: 0 },
          sources: {
            app: {
              url: `${stub.url}/threads/{id}`,
              timeoutMs: 5000,
              concurrency: 2,
            },
          },
          inferenceRules: [
            {
              name: 'notes',
              description: 'Text notes',
              match: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: {
                    type: 'object',
                    properties: { path: { type: 'string', glob: '**/*.txt' } },
                  },
                },
              },
              schema: [
                {
                  type: 'object',
                  properties: {
                    ...hijack,
                    domain: { type: 'string', set: 'notes' },
                  },
                },
              ],
            },
            {
              name: RULE,
              description: 'Chat thread',
              match: { type: 'object', required: ['source', 'json'] },
              schema: [
                {
                  type: 'object',
                  properties: {
                    ...hijack,
                    user_id: { type: 'string', set: '{{json.userId}}' },
                  },
                },
              ],
              template: '{{userId}}: {{text}}',
            },
          ],
        },
      });
      await harness.processor.processFile(file);
      const res = await harness.app.inject({
        method: 'POST',
        url: '/documents?wait=true',
        payload: { documents: [{ source: REF, rule: RULE }] },
      });
      if (!JSON.stringify(res.json()).includes('"indexed"')) {
        throw new Error(`Seeding failed: ${res.body}`);
      }
    });

    afterAll(async () => {
      await harness.close();
      await stub.close();
      await rm(watchDir, { recursive: true, force: true });
    });

    const post = async (url: string, payload: object) =>
      (
        await harness.app.inject({ method: 'POST', url, payload })
      ).json<unknown>();
    const filePayload = () => harness.vectorStore.getPayload(pointId(file, 0));
    const sourcePayload = () =>
      harness.vectorStore.getPayload(sourcePointId(REF, 0));
    const reindexIdle = async () => {
      const res = await harness.app.inject({ url: '/status' });
      return !res.json<{ health: { reindex: { active: boolean } } }>().health
        .reindex.active;
    };

    it(
      'never lets a rule overwrite identity fields at index time',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'A rule gives a file the identity of another, so one replaces or hides the other.',
        },
      },
      async () => {
        expect(await filePayload()).toMatchObject({
          file_path: normalizeSlashes(file),
          domain: 'notes',
          total_chunks: 1,
        });
        expect(await filePayload()).not.toHaveProperty('source');
        expect(await sourcePayload()).toMatchObject({
          source: REF,
          source_rule: RULE,
          total_chunks: 1,
        });
        expect(await sourcePayload()).not.toHaveProperty('file_path');
      },
    );

    it(
      'a live prune deletes an orphaned file point and never a source point',
      {
        meta: {
          harm: 'data-loss',
          catches: 'A prune deletes every document that came from a source.',
        },
      },
      async () => {
        const orphan = join(watchDir, 'deleted.txt');
        await harness.vectorStore.upsert([
          {
            id: pointId(orphan, 0),
            vector: Array.from({ length: HARNESS_DIMENSIONS }, () => 0.5),
            payload: {
              file_path: normalizeSlashes(orphan),
              chunk_index: 0,
              total_chunks: 1,
            },
          },
        ]);

        expect(
          await post('/reindex', { scope: 'prune', dryRun: true }),
        ).toMatchObject({
          plan: { toDelete: 1 },
        });
        expect(await post('/reindex', { scope: 'prune' })).toMatchObject({
          status: 'started',
        });
        await waitFor(
          async () =>
            (await harness.vectorStore.getPayload(pointId(orphan, 0))) ===
              null && (await reindexIdle()),
        );

        expect(await sourcePayload()).toMatchObject({ source: REF });
        expect(await filePayload()).toMatchObject({
          file_path: normalizeSlashes(file),
        });
      },
    );
  },
);
