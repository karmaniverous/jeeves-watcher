import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import { stub } from '../test/stub';
import { RateLimitedEmbeddingProvider } from './rateLimitedProvider';
import { makeInner, track } from './rateLimitedTestHelpers';
import { EmbeddingRateLimitError } from './rateLimitError';

const search = { interactive: true };

/** A limiter whose first provider call answers a 429 asking for `pauseMs`. */
function pausedBy(pauseMs: number, rateLimitPerMinute?: number) {
  const { inner, embed } = makeInner();
  const logger = createMockLogger();
  embed.mockRejectedValueOnce(new EmbeddingRateLimitError('429', pauseMs));
  const limited = new RateLimitedEmbeddingProvider(inner, {
    rateLimitPerMinute,
    maxBackoffMs: 60_000,
    logger: stub(logger),
  });
  return { limited, embed, logger };
}

describe('RateLimitedEmbeddingProvider search during a pause', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'frees the slot when a search fails for another reason',
    {
      meta: {
        harm: 'outage',
        catches: 'One failed search blocks all later ones.',
      },
    },
    async () => {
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
    },
  );
});
