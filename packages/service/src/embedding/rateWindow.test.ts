import { describe, expect, it } from 'vitest';

import { RATE_WINDOW_MS, RateWindow } from './rateWindow';

/** An item window, as the limiter builds it (reserve at most 60). */
const items = (perMinute: number) => new RateWindow(perMinute, 60);

describe('RateWindow', () => {
  it(
    'lets a request over the capacity through once the window is empty',
    {
      meta: {
        harm: 'outage',
        catches:
          'A large text waits for ever and holds up everything behind it.',
      },
    },
    () => {
      const window = items(10);
      expect(window.waitMs(11, 0, true)).toBe(0);
      window.take(3, 0);
      window.take(2, 5_000);
      expect(window.waitMs(11, 10_000, true)).toBe(
        RATE_WINDOW_MS + 5_000 - 10_000,
      );
      expect(window.waitMs(10, 10_000)).toBe(RATE_WINDOW_MS + 5_000 - 10_000);
    },
  );
});
