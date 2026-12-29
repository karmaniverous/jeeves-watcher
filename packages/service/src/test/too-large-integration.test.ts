import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { pointId } from '../pointId';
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
const PATH = '/threads/chat/thread/big';

/** Text that splits into `n` chunks of the harness's 100-character chunk size. */
function textOfChunks(n: number): string {
  return Array.from({ length: n }, (_, i) =>
    `paragraph ${String(i)} `.padEnd(95, 'x'),
  ).join('\n\n');
}

describe.skipIf(!qdrantAvailable())(
  'Processing ceilings (requires Qdrant)',
  () => {
    let harness: ServiceHarness;
    let stub: StubSourceServer;
    let watchDir: string;

    beforeAll(async () => {
      watchDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-it-big-'));
      stub = await startStubSourceServer({
        [PATH]: { body: { userId: 'u1', text: textOfChunks(12) } },
      });
      harness = await startServiceHarness({
        label: 'too_large',
        config: {
          api: { cacheTtlMs: 0 },
          watch: { paths: [join(watchDir, '**/*')], ignored: [] },
          processing: {
            maxFileBytes: 4000,
            maxChunksPerFile: 10,
            maxTextBytes: 3000,
          },
          embedding: {
            provider: 'mock',
            model: 'mock',
            dimensions: HARNESS_DIMENSIONS,
            chunkSize: 100,
            chunkOverlap: 0,
            concurrency: 4,
            rateLimitPerMinute: 100000,
          },
          sources: {
            app: {
              url: `${stub.url}/threads/{id}`,
              timeoutMs: 2000,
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
                  },
                },
              ],
              template: '{{userId}}: {{text}}',
            },
          ],
        },
      });
    });

    afterAll(async () => {
      await harness.close();
      await stub.close();
      await rm(watchDir, { recursive: true, force: true });
    });

    async function chunk0(file: string) {
      return harness.vectorStore.getPayload(pointId(file, 0));
    }

    it(
      'deletes a file over maxFileBytes before extraction',
      {
        meta: {
          harm: 'outage',
          catches: 'A huge file is read into memory and stops the service.',
        },
      },
      async () => {
        const file = join(watchDir, 'huge.md');
        await writeFile(file, textOfChunks(3), 'utf8');
        await harness.processor.processFile(file);
        expect(await chunk0(file)).not.toBeNull();

        await writeFile(file, 'z'.repeat(5000), 'utf8');
        await harness.processor.processFile(file);
        expect(await chunk0(file)).toBeNull();
        expect(harness.issuesManager.getAll()[file]?.[0]?.message).toContain(
          'maxFileBytes',
        );
      },
    );
  },
);
