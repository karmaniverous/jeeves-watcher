/**
 * @module embedding/rateLimitedProvider.deadline.test
 * RateLimitedEmbeddingProvider search under a saturated bucket (0.24.0 Design 11, D224): search retries 429s until its next attempt would start past its deadline, its back-off is jittered, and the 429 it gives up on pauses background calls only, so the next search still makes its attempt.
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

/** A limiter whose provider always answers 429 with no requested delay. */
function saturated() {
  const { inner, embed } = makeInner();
  const logger = createMockLogger();
  embed.mockRejectedValue(new EmbeddingRateLimitError('429'));
  const limited = new RateLimitedEmbeddingProvider(inner, {
    maxBackoffMs: 60_000,
    logger: logger as never,
  });
  return { limited, embed, logger };
}

describe('RateLimitedEmbeddingProvider search under a saturated bucket', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries until the next attempt would start past the deadline', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1 - Number.EPSILON);
    const { limited, embed } = saturated();
    const query = track(limited.embed(['q'], SEARCH_EMBED_BUDGET));
    // Back-off 1, 2 and 4 s: attempts at 0, 1, 3 and 7 s; the next (8 s) passes 10 s.
    await vi.advanceTimersByTimeAsync(6_999);
    expect(query.done).toBe(false);
    expect(embed).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(embed).toHaveBeenCalledTimes(4);
    expect(query.error).toBeInstanceOf(EmbeddingUnavailableError);
    expect((query.error as Error).message).toContain('after 4 attempts');
  });

  it.each([
    [3_000, 3], // the second pause ends at the deadline: one more attempt
    [2_999, 2], // it ends past the deadline: give up
  ])(
    'with a %i ms budget, gives up after %i attempts',
    async (maxWaitMs, attempts) => {
      vi.spyOn(Math, 'random').mockReturnValue(1 - Number.EPSILON);
      const { limited, embed } = saturated();
      const query = track(
        limited.embed(['q'], { ...SEARCH_EMBED_BUDGET, maxWaitMs }),
      );
      await vi.advanceTimersByTimeAsync(maxWaitMs);
      expect(embed).toHaveBeenCalledTimes(attempts);
      expect((query.error as Error).message).toContain(
        `after ${String(attempts)} attempts`,
      );
    },
  );

  it('jitters a search back-off between half and all of it', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { limited, embed, logger } = saturated();
    void limited.embed(['q'], SEARCH_EMBED_BUDGET).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(logger.warn).toHaveBeenLastCalledWith(
      expect.objectContaining({ pauseMs: 500, setBy: 'interactive' }),
      expect.any(String),
    );
    await vi.advanceTimersByTimeAsync(500);
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('does not jitter a background back-off', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const { limited, logger } = saturated();
    void limited.embed(['doc']).catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(logger.warn).toHaveBeenLastCalledWith(
      expect.objectContaining({ pauseMs: 1_000, setBy: 'background' }),
      expect.any(String),
    );
  });

  it('lets the next search try at once after one gives up, while indexing waits', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(1 - Number.EPSILON);
    const { limited, embed, logger } = saturated();
    const first = track(limited.embed(['q1'], SEARCH_EMBED_BUDGET));
    await vi.advanceTimersByTimeAsync(7_000);
    expect(first.error).toBeInstanceOf(EmbeddingUnavailableError);
    expect(logger.warn).toHaveBeenLastCalledWith(
      expect.objectContaining({ givesUp: true, setBy: 'interactive' }),
      expect.stringContaining('background'),
    );

    embed.mockResolvedValue([[0.1, 0.2]]);
    const indexing = track(limited.embed(['doc']));
    const next = track(limited.embed(['q2'], SEARCH_EMBED_BUDGET));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done && next.error === undefined).toBe(true);
    expect(indexing.done).toBe(false);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(indexing.done).toBe(true);
  });
});
