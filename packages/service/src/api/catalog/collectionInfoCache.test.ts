/**
 * @module api/catalog/collectionInfoCache.test
 * `GET /status` collection figures from a cache (#317): bounded waits while the vector store is slow, refresh of stale figures, age, and errors that never carry the store's own text.
 */

import { describe, expect, it, vi } from 'vitest';

import {
  COLLECTION_INFO_UNAVAILABLE,
  COLLECTION_READ_FAILED,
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

/** A cache with warm figures (1 point) read at time 0, on a test clock. */
async function warmCache(
  options: { refreshMs?: number; slowMs?: number; readWaitMs?: number } = {},
) {
  const { fetch, calls } = controlledFetch();
  const clock = { now: 0 };
  const onReadFailed = vi.fn();
  const cache = new CollectionInfoCache(fetch, {
    now: () => clock.now,
    refreshMs: 100,
    readWaitMs: 5,
    onReadFailed,
    ...options,
  });
  const first = cache.read();
  calls[0]?.resolve({ pointCount: 1, dimensions: 3 });
  await first;
  return { cache, fetch, calls, clock, onReadFailed };
}

describe('CollectionInfoCache', () => {
  it('answers the first read as soon as the figures arrive', async () => {
    const { fetch, calls } = controlledFetch();
    let now = 1_000;
    // A wait far beyond the test timeout: only the read's end can answer.
    const cache = new CollectionInfoCache(fetch, {
      now: () => now,
      readWaitMs: 60_000,
    });
    const read = cache.read();
    now = 1_010;
    calls[0]?.resolve({ pointCount: 7, dimensions: 3 });
    await expect(read).resolves.toEqual({
      pointCount: 7,
      dimensions: 3,
      ageMs: 0,
    });
  });

  it('keeps the recorded embedding and nothing else the read returns', async () => {
    const { fetch, calls } = controlledFetch();
    const cache = new CollectionInfoCache(fetch, { now: () => 0 });
    const read = cache.read();
    const embedding = { provider: 'gemini', model: 'g', dimensions: 3 };
    calls[0]?.resolve({
      pointCount: 7,
      dimensions: 3,
      embedding,
      payloadFields: {},
    } as CollectionFigures);
    await expect(read).resolves.toEqual({
      pointCount: 7,
      dimensions: 3,
      embedding,
      ageMs: 0,
    });
  });

  it('throws a fixed message, with the cause, when there are no figures', async () => {
    const { fetch, calls } = controlledFetch();
    const cache = new CollectionInfoCache(fetch, { readWaitMs: 60_000 });
    const read = cache.read();
    const cause = new Error('connect ECONNREFUSED 10.0.0.5:6333');
    calls[0]?.reject(cause);
    const error = await read.then(
      () => new Error('resolved'),
      (e: unknown) => e as Error,
    );
    expect(error.message).toBe(COLLECTION_INFO_UNAVAILABLE);
    expect(error.cause).toBe(cause);
  });

  it('throws when no figures arrive within the wait, naming the timeout', async () => {
    const { fetch, calls } = controlledFetch();
    const cache = new CollectionInfoCache(fetch, { readWaitMs: 5 });
    const first = cache.read();
    calls[0]?.reject(new Error('connect ECONNREFUSED'));
    await expect(first).rejects.toThrow(COLLECTION_INFO_UNAVAILABLE);
    // The next read hangs: the cause is the timeout, not the earlier failure.
    const error = await cache.read().then(
      () => new Error('resolved'),
      (e: unknown) => e as Error,
    );
    expect(error.message).toBe(COLLECTION_INFO_UNAVAILABLE);
    expect((error.cause as Error).message).toBe(
      'No answer within 5 ms; the read continues.',
    );
  });

  it("a second cold read waits for the first one's figures", async () => {
    const { fetch, calls } = controlledFetch();
    const cache = new CollectionInfoCache(fetch, { readWaitMs: 60_000 });
    const first = cache.read();
    const second = cache.read();
    expect(fetch).toHaveBeenCalledOnce();
    calls[0]?.resolve({ pointCount: 7, dimensions: 3 });
    await expect(second).resolves.toMatchObject({ pointCount: 7 });
    await first;
  });

  it('never reports a negative age when the clock steps back, and refreshes once it catches up', async () => {
    const { cache, fetch, clock } = await warmCache();
    clock.now = -5_000;
    const snapshot = await cache.read();
    expect(snapshot.ageMs).toBe(0);
    expect(fetch).toHaveBeenCalledOnce();
    clock.now = 100; // refreshMs past the read
    await cache.read();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('uses a monotonic clock by default', async () => {
    const fetch = vi.fn(() =>
      Promise.resolve({ pointCount: 1, dimensions: 3 }),
    );
    const now = vi.spyOn(performance, 'now').mockReturnValue(1_000.4);
    const cache = new CollectionInfoCache(fetch);
    await cache.read();
    now.mockReturnValue(1_250.6);
    expect((await cache.read()).ageMs).toBe(251);
    now.mockRestore();
  });

  it('refreshes stale figures from the boundary on, and shows a quick read in the same reply', async () => {
    const { cache, fetch, calls, clock } = await warmCache({
      readWaitMs: 60_000,
    });
    clock.now = 99;
    await cache.read();
    expect(fetch).toHaveBeenCalledOnce();

    clock.now = 100;
    const read = cache.read();
    expect(fetch).toHaveBeenCalledTimes(2);
    calls[1]?.resolve({ pointCount: 2, dimensions: 3 });
    await expect(read).resolves.toEqual({
      pointCount: 2,
      dimensions: 3,
      ageMs: 0,
    });
  });

  it('answers from the cache after the wait while a refresh is slow, then reports it', async () => {
    const { cache, fetch, calls, clock } = await warmCache({ slowMs: 1_000 });
    clock.now = 150;
    await expect(cache.read()).resolves.toEqual({
      pointCount: 1,
      dimensions: 3,
      ageMs: 150,
    });
    expect(fetch).toHaveBeenCalledTimes(2);

    clock.now = 1_149; // in flight 999 ms
    expect((await cache.read()).error).toBeUndefined();
    clock.now = 1_150; // in flight exactly slowMs
    expect((await cache.read()).error).toBe(
      'Reading the collection figures has taken over 1000 ms.',
    );
    expect(fetch).toHaveBeenCalledTimes(2); // one read at a time

    calls[1]?.resolve({ pointCount: 2, dimensions: 3 });
    await flush();
    await expect(cache.read()).resolves.toEqual({
      pointCount: 2,
      dimensions: 3,
      ageMs: 0,
    });
  });

  it('reports a failed read in the same reply with fixed text, logs it once per outage, and clears it', async () => {
    const { cache, calls, clock, onReadFailed } = await warmCache({
      readWaitMs: 60_000,
    });
    const cause = new Error('connect ECONNREFUSED 10.0.0.5:6333');
    clock.now = 200;
    const failing = cache.read();
    calls[1]?.reject(cause);
    const failed = await failing;
    expect(failed).toEqual({
      pointCount: 1,
      dimensions: 3,
      ageMs: 200,
      error: COLLECTION_READ_FAILED,
    });
    expect(onReadFailed).toHaveBeenCalledExactlyOnceWith(cause);

    // Still down: the next read fails too, without a second log line.
    const again = cache.read();
    calls[2]?.reject(new Error('still down'));
    expect((await again).error).toBe(COLLECTION_READ_FAILED);
    expect(onReadFailed).toHaveBeenCalledOnce();

    // Back up: the reply that starts the read already shows the recovery.
    const recovered = cache.read();
    calls[3]?.resolve({ pointCount: 5, dimensions: 3 });
    expect(await recovered).toEqual({ pointCount: 5, dimensions: 3, ageMs: 0 });

    // A new outage is logged again.
    clock.now = 400;
    const next = cache.read();
    calls[4]?.reject(cause);
    await next;
    expect(onReadFailed).toHaveBeenCalledTimes(2);
  });
});
