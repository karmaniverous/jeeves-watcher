/**
 * @module embedding/rateLimitedProvider.interactive.test
 * RateLimitedEmbeddingProvider search during a pause (0.24.0 Design 11, D222): a background 429 holds background callers while a search makes its attempt; one interactive attempt at a time (a second search waits for the slot, not the pause, within its budget); a search's own 429 pauses every caller; a fail-fast pause fails searches too; the slot frees after a failed search and stays held when a search that never had it gives up; the holder's provider retries go through; the pause log names who set it.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SEARCH_EMBED_BUDGET } from '../api/catalog/searchHandler';
import { createMockLogger } from '../test/parcelStub';
import { RateLimitedEmbeddingProvider } from './rateLimitedProvider';
import { makeInner, track } from './rateLimitedTestHelpers';
import {
  EmbeddingRateLimitError,
  EmbeddingUnavailableError,
} from './rateLimitError';

const search = { interactive: true };

/** A limiter whose first provider call answers a 429 asking for `pauseMs`. */
function pausedBy(pauseMs: number, rateLimitPerMinute?: number) {
  const { inner, embed } = makeInner();
  const logger = createMockLogger();
  embed.mockRejectedValueOnce(new EmbeddingRateLimitError('429', pauseMs));
  const limited = new RateLimitedEmbeddingProvider(inner, {
    rateLimitPerMinute,
    maxBackoffMs: 60_000,
    logger: logger as never,
  });
  return { limited, embed, logger };
}

/** A promise and its resolver. */
function deferred() {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('RateLimitedEmbeddingProvider search during a pause', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lets a search make its attempt through a pause a background call set', async () => {
    const { limited, embed, logger } = pausedBy(30_000);
    const indexing = track(limited.embed(['doc']));
    await vi.advanceTimersByTimeAsync(0);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ setBy: 'background' }),
      expect.stringContaining('background'),
    );

    const query = track(limited.embed(['q'], search));
    const other = track(limited.embed(['doc 2']));
    await vi.advanceTimersByTimeAsync(0);
    expect(query.done && query.error === undefined).toBe(true);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(other.done).toBe(false);
    expect(indexing.done).toBe(false);

    await vi.advanceTimersByTimeAsync(30_000);
    expect(other.done && indexing.done).toBe(true);
  });

  it('lets one search attempt through at a time; the next takes the freed slot', async () => {
    const { limited, embed } = pausedBy(30_000);
    void limited.embed(['doc']);
    await vi.advanceTimersByTimeAsync(0);

    const slow = deferred();
    embed.mockImplementationOnce(async (texts) => {
      await slow.promise;
      return texts.map(() => [0.1, 0.2]);
    });
    const first = track(limited.embed(['q1'], search));
    const second = track(limited.embed(['q2'], search));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(second.done).toBe(false);

    slow.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(first.done && second.done).toBe(true);
    expect(second.error).toBeUndefined();
    expect(Date.now()).toBeLessThan(30_000);
  });

  it("lets a search's provider retry through the pause on the slot it holds", async () => {
    const { limited, embed } = pausedBy(30_000);
    void limited.embed(['doc']);
    await vi.advanceTimersByTimeAsync(0);

    embed.mockImplementationOnce(async (texts, options) => {
      await options?.beforeRetry?.();
      return texts.map(() => [0.1, 0.2]);
    });
    const query = track(limited.embed(['q'], search));
    await vi.advanceTimersByTimeAsync(0);
    expect(query.done && query.error === undefined).toBe(true);
  });

  it('lets a second search wait for the slot within its 10 s, however long the pause', async () => {
    const { limited, embed } = pausedBy(30_000);
    void limited.embed(['doc']);
    await vi.advanceTimersByTimeAsync(0);

    const slow = deferred();
    embed.mockImplementationOnce(async (texts) => {
      await slow.promise;
      return texts.map(() => [0.1, 0.2]);
    });
    void limited.embed(['q1'], SEARCH_EMBED_BUDGET);
    const second = track(limited.embed(['q2'], SEARCH_EMBED_BUDGET));
    await vi.advanceTimersByTimeAsync(50);
    expect(second.done).toBe(false);
    slow.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(second.done && second.error === undefined).toBe(true);
  });

  it('fails a second search at its deadline when the slot stays held', async () => {
    const { limited, embed } = pausedBy(30_000);
    void limited.embed(['doc']);
    await vi.advanceTimersByTimeAsync(0);

    embed.mockImplementationOnce(
      () => new Promise<number[][]>(() => undefined),
    );
    void limited.embed(['q1'], SEARCH_EMBED_BUDGET);
    const second = track(limited.embed(['q2'], SEARCH_EMBED_BUDGET));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(second.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(second.error).toBeInstanceOf(EmbeddingUnavailableError);
    expect(second.error).toMatchObject({
      message: expect.stringContaining('slot') as unknown,
      retryAfterMs: 0,
    });
  });

  it('fails a second search at once when the rate window, not the slot, passes its deadline', async () => {
    const { limited } = pausedBy(30_000, 1);
    void limited.embed(['doc']); // takes the minute's one item, then 429
    await vi.advanceTimersByTimeAsync(0);
    void limited.embed(['q1'], search); // holds the slot, waits for the window
    await vi.advanceTimersByTimeAsync(0);
    const second = track(limited.embed(['q2'], SEARCH_EMBED_BUDGET));
    await vi.advanceTimersByTimeAsync(0);
    expect(second.error).toBeInstanceOf(EmbeddingUnavailableError);
  });

  it('keeps the slot held when a search that never had it gives up', async () => {
    const { limited, embed } = pausedBy(30_000);
    void limited.embed(['doc']);
    await vi.advanceTimersByTimeAsync(0);

    const slow = deferred();
    embed.mockImplementationOnce(async (texts) => {
      await slow.promise;
      return texts.map(() => [0.1, 0.2]);
    });
    void limited.embed(['q1'], search);
    await vi.advanceTimersByTimeAsync(0);
    const gaveUp = track(limited.embed(['q2'], { ...search, maxWaitMs: 100 }));
    await vi.advanceTimersByTimeAsync(100);
    expect(gaveUp.error).toBeInstanceOf(EmbeddingUnavailableError);
    const third = track(limited.embed(['q3'], search));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(embed).toHaveBeenCalledTimes(2);
    expect(third.done).toBe(false);
    slow.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(third.done).toBe(true);
  });

  it('frees the slot when a search fails for another reason', async () => {
    const { limited, embed } = pausedBy(30_000);
    void limited.embed(['doc']);
    await vi.advanceTimersByTimeAsync(0);

    embed.mockRejectedValueOnce(new Error('boom'));
    const failed = track(limited.embed(['q1'], search));
    await vi.advanceTimersByTimeAsync(0);
    expect(failed.error).toBeInstanceOf(Error);
    const next = track(limited.embed(['q2'], search));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done && next.error === undefined).toBe(true);
  });

  it("holds every caller, searches included, after a search's own 429", async () => {
    const { limited, embed, logger } = pausedBy(30_000);
    const query = track(limited.embed(['q'], search));
    await vi.advanceTimersByTimeAsync(0);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ setBy: 'interactive' }),
      expect.stringContaining('search'),
    );
    const other = track(limited.embed(['q2'], search));
    await vi.advanceTimersByTimeAsync(29_999);
    expect(embed).toHaveBeenCalledTimes(1);
    expect(query.done || other.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(query.done && other.done).toBe(true);
  });

  it('fails a search fast during a pause over the ceiling', async () => {
    const { limited } = pausedBy(120_000);
    const indexing = track(limited.embed(['doc']));
    await vi.advanceTimersByTimeAsync(0);
    expect(indexing.error).toBeInstanceOf(EmbeddingUnavailableError);
    await expect(limited.embed(['q'], search)).rejects.toBeInstanceOf(
      EmbeddingUnavailableError,
    );
  });
});
