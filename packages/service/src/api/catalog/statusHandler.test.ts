import { describe, expect, it } from 'vitest';

import { stub } from '../../test/stub';
import { createCatalogStatusSource } from './statusHandler';

describe('GET /status with a slow vector store (#317)', () => {
  it(
    'answers from cached figures within a few hundred ms and reports degraded',
    {
      meta: {
        harm: 'outage',
        catches:
          'A slow vector store makes the status hang, so monitoring takes the service for dead.',
      },
    },
    async () => {
      let calls = 0;
      let now = 0;
      const source = createCatalogStatusSource({
        vectorStore: {
          getCollectionInfo: () =>
            ++calls === 1
              ? Promise.resolve({ pointCount: 7, dimensions: 3 })
              : new Promise(() => undefined), // Qdrant hangs from now on
        },
        getConfig: () => ({ vectorStore: { collectionName: 'watcher' } }),
        reindexTracker: stub({ getStatus: () => ({ active: false }) }),
        collectionInfo: {
          now: () => now,
          refreshMs: 1_000,
          slowMs: 2_000,
          readWaitMs: 50,
        },
      });
      await source();

      now = 5_000;
      const started = performance.now();
      const stale = await source(); // starts the hanging refresh
      expect(performance.now() - started).toBeLessThan(300);
      expect(stale.body.status).toBe('healthy');
      expect(stale.body.health.collection).toMatchObject({
        pointCount: 7,
        ageMs: 5_000,
      });

      now = 8_000;
      const slow = await source();
      expect(slow.body.status).toBe('degraded');
      expect(slow.body.health.collection).toMatchObject({
        pointCount: 7,
        error: expect.stringContaining('taken over') as unknown,
      });
    },
  );
});
