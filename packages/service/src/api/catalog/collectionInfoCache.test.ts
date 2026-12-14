/**
 * @module api/catalog/collectionInfoCache.test
 * `GET /status` collection figures from a cache (#317): fast answers while the vector store is slow, background refresh, age, and errors.
 */

import { describe, expect, it, vi } from 'vitest';

import {
  COLLECTION_INFO_UNAVAILABLE,
  type CollectionFigures,
  CollectionInfoCache,
} from './collectionInfoCache';

/** A fetch whose calls are settled by the test. */
function controlledFetch() {
  const calls: Array<{
    resolve: (f: CollectionFigures) => void;
    reject: (e: Error) => void;
  }> = [];
  const fetch = vi.fn(
    () =>
      new Promise<CollectionFigures>((resolve, reject) => {
        calls.push({ resolve, reject });
      }),
  );
  return { fetch, calls };
}

/** Let settled promises run their handlers. */
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('CollectionInfoCache', () => {
  it('answers the first read once the figures arrive within the wait', async () => {
    const { fetch, calls } = controlledFetch();
    let now = 1_000;
    const cache = new CollectionInfoCache(fetch, { now: () => now });
    const read = cache.read();
    now = 1_010;
    calls[0]?.resolve({ pointCount: 7, dimensions: 3 });
    await expect(read).resolves.toEqual({
      pointCount: 7,
      dimensions: 3,
      ageMs: 0,
    });
  });

  it('throws when no figures arrive within the first wait', async () => {
    const { fetch } = controlledFetch();
    const cache = new CollectionInfoCache(fetch, { firstReadWaitMs: 5 });
    await expect(cache.read()).rejects.toThrow(COLLECTION_INFO_UNAVAILABLE);
  });

  it('serves cached figures at once while a refresh is slow, then reports it', async () => {
    const { fetch, calls } = controlledFetch();
    let now = 0;
    const cache = new CollectionInfoCache(fetch, {
      now: () => now,
      refreshMs: 100,
      slowMs: 1_000,
    });
    const first = cache.read();
    calls[0]?.resolve({ pointCount: 1, dimensions: 3 });
    await first;

    now = 150; // stale: starts a refresh, answers from the cache
    await expect(cache.read()).resolves.toEqual({
      pointCount: 1,
      dimensions: 3,
      ageMs: 150,
    });
    expect(fetch).toHaveBeenCalledTimes(2);

    now = 1_200; // the refresh has run for over slowMs
    const slow = await cache.read();
    expect(slow.error).toContain('taken over 1000 ms');
    expect(fetch).toHaveBeenCalledTimes(2); // one read at a time

    calls[1]?.resolve({ pointCount: 2, dimensions: 3 });
    await flush();
    await expect(cache.read()).resolves.toEqual({
      pointCount: 2,
      dimensions: 3,
      ageMs: 0,
    });
  });

  it('keeps the last figures and reports a failed refresh until one succeeds', async () => {
    const { fetch, calls } = controlledFetch();
    let now = 0;
    const cache = new CollectionInfoCache(fetch, {
      now: () => now,
      refreshMs: 100,
    });
    const first = cache.read();
    calls[0]?.resolve({ pointCount: 1, dimensions: 3 });
    await first;

    now = 200;
    await cache.read();
    calls[1]?.reject(new Error('qdrant down'));
    await flush();
    const failed = await cache.read(); // starts a third read
    expect(failed).toMatchObject({ pointCount: 1, ageMs: 200 });
    expect(failed.error).toBe(
      'Reading the collection figures failed: qdrant down',
    );

    calls[2]?.resolve({ pointCount: 5, dimensions: 3 });
    await flush();
    expect((await cache.read()).error).toBeUndefined();
  });

  it('does not refresh fresh figures', async () => {
    const { fetch, calls } = controlledFetch();
    let now = 0;
    const cache = new CollectionInfoCache(fetch, {
      now: () => now,
      refreshMs: 100,
    });
    const first = cache.read();
    calls[0]?.resolve({ pointCount: 1, dimensions: 3 });
    await first;
    now = 99;
    await cache.read();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('reports a failure that is not an Error by its text', async () => {
    let now = 0;
    const fetch = vi
      .fn<() => Promise<CollectionFigures>>()
      .mockReturnValue(new Promise(() => undefined))
      .mockResolvedValueOnce({ pointCount: 1, dimensions: 3 })
      .mockRejectedValueOnce('timeout');
    const cache = new CollectionInfoCache(fetch, {
      now: () => now,
      refreshMs: 1,
    });
    await cache.read();
    now = 5;
    await cache.read();
    await flush();
    expect((await cache.read()).error).toBe(
      'Reading the collection figures failed: timeout',
    );
  });
});
