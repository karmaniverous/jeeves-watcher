/**
 * @module embedding/limiterWindows.test
 * LimiterWindows: the token estimate (4 characters a token, at least 1 a text), batches split to fit both windows (an oversized text alone), the wait of whichever window binds, limits added, changed and removed, and calibration giving the count to the last token grant (the request that succeeded) and zeroing earlier attempts'.
 */

import { describe, expect, it } from 'vitest';

import { estimateTokens, LimiterWindows } from './limiterWindows';
import { RATE_WINDOW_MS } from './rateWindow';

/** A text of `tokens` estimated tokens. */
const text = (tokens: number) => 'x'.repeat(tokens * 4);

describe('estimateTokens', () => {
  it('counts 4 characters a token, rounded up, at least 1 a text', () => {
    expect(estimateTokens(['abcd', 'abcde', ''])).toBe(1 + 2 + 1);
    expect(estimateTokens([])).toBe(0);
  });
});

describe('LimiterWindows', () => {
  it('splits a batch to fit the item and the token capacity, in order', () => {
    const windows = new LimiterWindows({
      rateLimitPerMinute: 3,
      tokensPerMinute: 100,
    });
    const texts = [text(40), text(40), text(40), 'a', 'b', 'c', 'd'];
    expect(windows.split(texts, true).map((slice) => slice.length)).toEqual([
      2, 3, 2,
    ]);
    // Background capacity: 2 items (reserve 1), 90 tokens.
    expect(windows.split(texts, false).map((slice) => slice.length)).toEqual([
      2, 2, 2, 1,
    ]);
  });

  it('sends a text over the token capacity alone', () => {
    const windows = new LimiterWindows({ tokensPerMinute: 10 });
    expect(
      windows.split(['a', text(50), 'b'], true).map((s) => s.length),
    ).toEqual([1, 1, 1]);
    expect(windows.split([text(50), 'b'], true)).toEqual([[text(50)], ['b']]);
  });

  it('fills a request to exactly the token capacity', () => {
    const windows = new LimiterWindows({ tokensPerMinute: 10 }); // background 9
    expect(
      windows.split([text(3), text(3), text(3)], false).map((s) => s.length),
    ).toEqual([3]);
  });

  it('keeps a batch whole without limits', () => {
    const windows = new LimiterWindows({ rateLimitPerMinute: 0 });
    expect(windows.split(['a', 'b', 'c'], false)).toEqual([['a', 'b', 'c']]);
    expect(windows.split([], false)).toEqual([]);
    expect(windows.waitMs({ items: 1e6, tokens: 1e9 }, 0, false)).toBe(0);
  });

  it('waits on whichever window binds', () => {
    const windows = new LimiterWindows({
      rateLimitPerMinute: 10,
      tokensPerMinute: 100,
    });
    windows.take({ items: 9, tokens: 10 }, 0);
    expect(windows.waitMs({ items: 1, tokens: 1 }, 1_000, false)).toBe(
      RATE_WINDOW_MS - 1_000,
    );
    const tokens = new LimiterWindows({
      rateLimitPerMinute: 10,
      tokensPerMinute: 100,
    });
    tokens.take({ items: 1, tokens: 90 }, 0);
    expect(tokens.waitMs({ items: 1, tokens: 1 }, 1_000, false)).toBe(
      RATE_WINDOW_MS - 1_000,
    );
    expect(tokens.waitMs({ items: 1, tokens: 10 }, 1_000, true)).toBe(0);
  });

  it('gives the reported count to the last token grant and zeroes the earlier ones', () => {
    const windows = new LimiterWindows({ tokensPerMinute: 100 });
    const first = windows.take({ items: 1, tokens: 50 }, 0);
    const retry = windows.take({ items: 1, tokens: 40 }, 0);
    expect(windows.waitMs({ items: 1, tokens: 20 }, 0, true)).toBe(
      RATE_WINDOW_MS,
    );
    windows.calibrate([first, retry], 30);
    expect(first.tokens?.units).toBe(0);
    expect(retry.tokens?.units).toBe(30);
    expect(windows.waitMs({ items: 1, tokens: 70 }, 0, true)).toBe(0);
  });

  it('takes no token grant and calibrates nothing without a token window', () => {
    const windows = new LimiterWindows({ rateLimitPerMinute: 10 });
    const grant = windows.take({ items: 1, tokens: 50 }, 0);
    expect(grant).toEqual({});
    windows.calibrate([grant], 5);
    expect(windows.waitMs({ items: 9, tokens: 1 }, 0, true)).toBe(0);
  });

  it('skips a grant taken before the token window was added', () => {
    const windows = new LimiterWindows({ rateLimitPerMinute: 10 });
    const before = windows.take({ items: 1, tokens: 50 }, 0);
    windows.update({ rateLimitPerMinute: 10, tokensPerMinute: 100 });
    const after = windows.take({ items: 1, tokens: 50 }, 0);
    windows.calibrate([after, before], 5);
    expect(after.tokens?.units).toBe(5);
    expect(windows.waitMs({ items: 1, tokens: 95 }, 0, true)).toBe(0);
  });

  it('adds, changes and removes windows, keeping the grants of a changed one', () => {
    const windows = new LimiterWindows({ rateLimitPerMinute: 10 });
    windows.take({ items: 8, tokens: 80 }, 0);
    windows.update({ rateLimitPerMinute: 5, tokensPerMinute: 100 });
    expect(windows.limits).toEqual({
      rateLimitPerMinute: 5,
      tokensPerMinute: 100,
    });
    // The item grant (8) holds under the new limit; the new token window starts empty.
    expect(windows.waitMs({ items: 1, tokens: 1 }, 1_000, true)).toBe(
      RATE_WINDOW_MS - 1_000,
    );
    windows.update({ tokensPerMinute: 100 });
    expect(windows.waitMs({ items: 1, tokens: 90 }, 1_000, true)).toBe(0);
    expect(windows.limits).toEqual({
      rateLimitPerMinute: undefined,
      tokensPerMinute: 100,
    });
  });
});
