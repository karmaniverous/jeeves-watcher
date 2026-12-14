/**
 * @module api/catalog/statusHandler.test
 * `createCatalogStatusSource` builds a `StatusHandler` with the same health
 * shape `GET /status` already returns, including `initialScan` when a
 * tracker is given.
 */

import { describe, expect, it, vi } from 'vitest';

import { COLLECTION_READ_FAILED } from './collectionInfoCache';
import { createCatalogStatusSource } from './statusHandler';

describe('createCatalogStatusSource', () => {
  it('reports healthy status with collection and reindex health', async () => {
    const source = createCatalogStatusSource({
      vectorStore: {
        getCollectionInfo: () =>
          Promise.resolve({ pointCount: 7, dimensions: 3 }),
      },
      getConfig: () => ({ vectorStore: { collectionName: 'watcher' } }),
      version: '1.2.3',
      reindexTracker: { getStatus: () => ({ active: false }) } as never,
    });

    const result = await source();

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      name: 'watcher',
      version: '1.2.3',
      status: 'healthy',
      health: {
        collection: { name: 'watcher', pointCount: 7, dimensions: 3 },
        reindex: { active: false },
      },
    });
  });

  it('includes initialScan when a tracker is given', async () => {
    const source = createCatalogStatusSource({
      vectorStore: {
        getCollectionInfo: () =>
          Promise.resolve({ pointCount: 0, dimensions: 3 }),
      },
      getConfig: () => ({ vectorStore: { collectionName: 'watcher' } }),
      reindexTracker: { getStatus: () => ({ active: false }) } as never,
      initialScanTracker: {
        getStatus: () => ({ running: true }),
      } as never,
    });

    const result = await source();

    expect(result.body.health['initialScan']).toEqual({ running: true });
  });

  it('reports degraded status when the vector store read fails', async () => {
    const source = createCatalogStatusSource({
      vectorStore: {
        getCollectionInfo: () => Promise.reject(new Error('qdrant down')),
      },
      getConfig: () => ({ vectorStore: { collectionName: 'watcher' } }),
      reindexTracker: { getStatus: () => ({ active: false }) } as never,
    });

    const result = await source();

    expect(result.body.status).toBe('degraded');
    expect(result.body.health['error']).toBe('The health check failed.');
  });
});

describe('GET /status with a slow vector store (#317)', () => {
  it('answers from cached figures within a few hundred ms and reports degraded', async () => {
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
      reindexTracker: { getStatus: () => ({ active: false }) } as never,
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
    expect(stale.body.health['collection']).toMatchObject({
      pointCount: 7,
      ageMs: 5_000,
    });

    now = 8_000;
    const slow = await source();
    expect(slow.body.status).toBe('degraded');
    expect(slow.body.health['collection']).toMatchObject({
      pointCount: 7,
      error: expect.stringContaining('taken over') as unknown,
    });
  });

  it('logs a failed read with its cause and reports it without the store text', async () => {
    let calls = 0;
    let now = 0;
    const warn = vi.fn();
    const source = createCatalogStatusSource({
      vectorStore: {
        getCollectionInfo: () =>
          ++calls === 1
            ? Promise.resolve({ pointCount: 7, dimensions: 3 })
            : Promise.reject(new Error('connect ECONNREFUSED 10.0.0.5:6333')),
      },
      getConfig: () => ({ vectorStore: { collectionName: 'watcher' } }),
      reindexTracker: { getStatus: () => ({ active: false }) } as never,
      logger: { warn },
      collectionInfo: { now: () => now, refreshMs: 1_000 },
    });
    await source();

    now = 5_000;
    const down = await source();
    expect(down.body.status).toBe('degraded');
    expect(down.body.health['collection']).toMatchObject({
      pointCount: 7,
      error: COLLECTION_READ_FAILED,
    });
    expect(JSON.stringify(down.body)).not.toContain('ECONNREFUSED');
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[1])).toBe(
      'Reading the collection figures failed',
    );
  });
});
