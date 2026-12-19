/**
 * @module embedding/rateWindow.test
 * RateWindow: at most `limit` units in any 60 s, waits until enough earlier grants leave the window, the interactive reserve background requests leave free (capped), limit rounding, a request over the capacity waiting for an empty window, a grant replaced by the actual count, and a limit changed with the grants kept.
 */

import { describe, expect, it } from 'vitest';

import { RATE_WINDOW_MS, RateWindow } from './rateWindow';

/** An item window, as the limiter builds it (reserve at most 60). */
const items = (perMinute: number) => new RateWindow(perMinute, 60);

describe('RateWindow', () => {
  it('admits items up to the limit, then waits for the oldest grants to leave', () => {
    const window = items(100);
    expect(window.waitMs(60, 0, true)).toBe(0);
    window.take(60, 0);
    expect(window.waitMs(40, 1_000, true)).toBe(0);
    window.take(40, 1_000);

    // 30 more need the first grant (60) gone: at 60 s.
    expect(window.waitMs(30, 10_000, true)).toBe(RATE_WINDOW_MS - 10_000);
    // 100 need both gone: at 61 s.
    expect(window.waitMs(100, 10_000, true)).toBe(
      RATE_WINDOW_MS + 1_000 - 10_000,
    );
    // At exactly 60 s the first grant has expired.
    expect(window.waitMs(60, RATE_WINDOW_MS, true)).toBe(0);
    expect(window.waitMs(61, RATE_WINDOW_MS, true)).toBe(1_000);
  });

  it('leaves the reserve free of background requests for interactive ones', () => {
    const window = items(100);
    expect(window.backgroundLimit).toBe(90);
    window.take(90, 0);

    // A background request waits for the window to drain...
    expect(window.waitMs(1, 1_000)).toBe(RATE_WINDOW_MS - 1_000);
    // ...while an interactive one takes the reserve at once.
    expect(window.waitMs(10, 1_000, true)).toBe(0);
    window.take(10, 1_000);
    expect(window.waitMs(1, 2_000, true)).toBe(RATE_WINDOW_MS - 2_000);
  });

  it.each([
    [100, 90, 100],
    [4000, 3940, 4000],
    [5, 4, 5],
    [1, 1, 1],
  ])(
    'with a limit of %i, background requests take %i and interactive ones %i',
    (limit, background, interactive) => {
      const window = items(limit);
      expect(window.capacity(false)).toBe(background);
      expect(window.capacity(true)).toBe(interactive);
    },
  );

  it.each([
    [4000.9, 4000],
    [0.5, 1],
  ])('rounds %d items per minute down to %i (at least 1)', (rate, limit) => {
    expect(items(rate).limit).toBe(limit);
  });

  it('caps the reserve at its maximum', () => {
    const tokens = new RateWindow(250_000, 10_000);
    expect(tokens.backgroundLimit).toBe(240_000);
  });

  it('lets a request over the capacity through once the window is empty', () => {
    const window = items(10);
    expect(window.waitMs(11, 0, true)).toBe(0);
    window.take(3, 0);
    window.take(2, 5_000);
    expect(window.waitMs(11, 10_000, true)).toBe(
      RATE_WINDOW_MS + 5_000 - 10_000,
    );
    expect(window.waitMs(10, 10_000)).toBe(RATE_WINDOW_MS + 5_000 - 10_000);
  });

  it('replaces a grant by the actual count while it is in the window', () => {
    const window = items(100);
    const grant = window.take(90, 0);
    expect(window.waitMs(50, 1_000, true)).toBe(RATE_WINDOW_MS - 1_000);
    expect(window.adjust(grant, 40)).toBe(50);
    expect(grant.units).toBe(40);
    expect(window.waitMs(60, 1_000, true)).toBe(0);
    expect(window.waitMs(61, 1_000, true)).toBe(RATE_WINDOW_MS - 1_000);
  });

  it('ignores an adjustment of a grant that has left the window', () => {
    const window = items(100);
    const grant = window.take(90, 0);
    expect(window.waitMs(100, RATE_WINDOW_MS, true)).toBe(0);
    window.take(10, RATE_WINDOW_MS);
    expect(window.adjust(grant, 0)).toBe(0);
    expect(grant.units).toBe(90);
    expect(window.waitMs(95, RATE_WINDOW_MS, true)).toBe(RATE_WINDOW_MS);
  });

  it('lets an oversized request through when only grants adjusted to zero remain', () => {
    const window = items(10);
    window.adjust(window.take(5, 0), 0);
    expect(window.waitMs(20, 1_000, true)).toBe(0);
  });

  it('keeps the grants when the limit changes: lower holds, higher frees', () => {
    const window = items(100);
    window.take(80, 0);
    window.setLimit(50);
    expect(window.limit).toBe(50);
    expect(window.backgroundLimit).toBe(45);
    expect(window.waitMs(1, 1_000, true)).toBe(RATE_WINDOW_MS - 1_000);
    window.setLimit(200);
    expect(window.waitMs(100, 1_000, true)).toBe(0);
  });
});
