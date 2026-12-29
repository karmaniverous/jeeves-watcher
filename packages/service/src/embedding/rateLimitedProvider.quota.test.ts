import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SEARCH_EMBED_BUDGET } from '../api/catalog/searchHandler';
import { quotaProvider } from '../test/harness/quotaProvider';
import { RateLimitedEmbeddingProvider } from './rateLimitedProvider';
import { track } from './rateLimitedTestHelpers';

/** `n` distinct texts. */
const texts = (n: number, tag: string) =>
  Array.from({ length: n }, (_, i) => `${tag} ${String(i)}`);

describe('RateLimitedEmbeddingProvider against a per-item quota', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'answers searches at once while indexing keeps the window full',
    {
      meta: {
        harm: 'outage',
        catches:
          'Searches get no answer while a large folder is being indexed.',
      },
    },
    async () => {
      const fake = quotaProvider({ quotaPerMinute: 300, retryDelay: 0 });
      const limited = new RateLimitedEmbeddingProvider(fake.provider, {
        rateLimitPerMinute: 300,
        maxBackoffMs: 65_000,
      });

      // Five reindex workers send 30-text batches back to back: they fill
      // indexing's share (270 of 300) exactly, and would fill all 300
      // without the reserve.
      const workers = Array.from({ length: 5 }, (_, w) =>
        track(
          (async () => {
            for (let b = 0; b < 20; b++) {
              await limited.embed(texts(30, `w${String(w)}b${String(b)}`));
            }
          })(),
        ),
      );

      // Twenty searches, one every 3 s from 30 s in, each within its budget.
      await vi.advanceTimersByTimeAsync(30_000);
      const searches = [];
      for (let s = 0; s < 20; s++) {
        const search = track(
          limited.embed([`query ${String(s)}`], SEARCH_EMBED_BUDGET),
        );
        await vi.advanceTimersByTimeAsync(0);
        searches.push(search);
        await vi.advanceTimersByTimeAsync(3_000);
      }
      expect(searches.map((s) => s.done && s.error === undefined)).toEqual(
        searches.map(() => true),
      );
      expect(workers.some((w) => w.done)).toBe(false); // indexing still busy

      await vi.advanceTimersByTimeAsync(15 * 60_000);
      expect(workers.every((w) => w.done && w.error === undefined)).toBe(true);
      expect(fake.requests.filter((r) => r.outcome !== 'ok')).toEqual([]);
      expect(fake.peakItemsPerMinute()).toBeLessThanOrEqual(300);
    },
  );
});
