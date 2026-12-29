import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { RateLimitedEmbeddingProvider } from './rateLimitedProvider';
import { makeInner, track } from './rateLimitedTestHelpers';
import {
  EmbeddingRateLimitError,
  EmbeddingUnavailableError,
} from './rateLimitError';

describe('RateLimitedEmbeddingProvider', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'splits a batch larger than a request may take into requests that fit, in order',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A document larger than one request is stored with the vectors of other texts.',
      },
    },
    async () => {
      const { inner, embed } = makeInner();
      embed.mockImplementation((texts) =>
        Promise.resolve(texts.map((text) => [Number(text)])),
      );
      const limited = new RateLimitedEmbeddingProvider(inner, {
        rateLimitPerMinute: 40,
        maxBackoffMs: 60_000,
      });
      const texts = Array.from({ length: 100 }, (_, i) => String(i));

      // A background request takes at most 36: 40 less the reserve of 4.
      const call = track(limited.embed(texts));
      await vi.advanceTimersByTimeAsync(0);
      expect(embed.mock.calls.map(([sent]) => sent.length)).toEqual([36]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(embed.mock.calls.map(([sent]) => sent.length)).toEqual([36, 36]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(call.done).toBe(true);
      expect(embed.mock.calls.map(([sent]) => sent.length)).toEqual([
        36, 36, 28,
      ]);

      // An interactive call may take the whole limit per request.
      embed.mockClear();
      await vi.advanceTimersByTimeAsync(60_000);
      const search = track(
        limited.embed(texts.slice(0, 50), { interactive: true }),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(embed.mock.calls.map(([sent]) => sent.length)).toEqual([40]);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(search.done).toBe(true);
      expect(embed.mock.calls.map(([sent]) => sent.length)).toEqual([40, 10]);
      expect(call.value).toEqual(texts.map((text) => [Number(text)]));
    },
  );

  it(
    'pauses ALL callers for Retry-After after a 429, then retries',
    {
      meta: {
        harm: 'outage',
        catches:
          'Requests go on while the provider asks for a pause, so it never lets any through.',
      },
    },
    async () => {
      const { inner, embed } = makeInner();
      embed.mockRejectedValueOnce(new EmbeddingRateLimitError('429', 5_000));
      const limited = new RateLimitedEmbeddingProvider(inner, {
        maxBackoffMs: 60_000,
      });

      const first = track(limited.embed(['a']));
      await vi.advanceTimersByTimeAsync(0);
      expect(embed).toHaveBeenCalledTimes(1);

      // Another caller arriving during the pause must not hit the provider.
      const other = track(limited.embed(['b']));
      await vi.advanceTimersByTimeAsync(4_999);
      expect(embed).toHaveBeenCalledTimes(1);
      expect(first.done).toBe(false);
      expect(other.done).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(first.done).toBe(true);
      expect(other.done).toBe(true);
      expect(first.error).toBeUndefined();
      expect(embed).toHaveBeenCalledTimes(3);
    },
  );

  it(
    'gives up after the retry cap with EmbeddingUnavailableError',
    {
      meta: {
        harm: 'outage',
        catches: 'A provider that is down holds the queue for good.',
      },
    },
    async () => {
      const { inner, embed } = makeInner();
      const quota = new EmbeddingRateLimitError('quota', 1_000);
      embed.mockRejectedValue(quota);
      const limited = new RateLimitedEmbeddingProvider(inner, {
        maxBackoffMs: 60_000,
        attempts: 3,
      });

      // Pauses max(1 s, backoff): 1 s, then 2 s; the third 429 ends the budget.
      const call = track(limited.embed(['a']));
      await vi.advanceTimersByTimeAsync(2_999);
      expect(call.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(call.error).toBeInstanceOf(EmbeddingUnavailableError);
      const error = call.error as EmbeddingUnavailableError;
      expect(error.message).toContain('quota');
      expect(error.cause).toBe(quota);
      // The last 429's pause (4 s backoff) is still running when the budget runs out.
      expect(error.retryAfterMs).toBe(4_000);
      expect(embed).toHaveBeenCalledTimes(3);
    },
  );
});
