import { describe, expect, it, vi } from 'vitest';

import { oneAtATime } from './configWatchWiring';

vi.mock('./configWatcher', () => ({
  ConfigWatcher: vi.fn(function (this: { start: () => void }) {
    this.start = vi.fn();
  }),
}));

describe('oneAtATime', () => {
  it(
    'keeps going after a failed run',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'After one failed reload no config change is picked up any more.',
      },
    },
    async () => {
      const fn = vi
        .fn<() => Promise<void>>()
        .mockRejectedValueOnce(new Error('bad config'))
        .mockResolvedValue(undefined);
      const serial = oneAtATime(fn).run;
      await expect(serial()).resolves.toBeUndefined();
      await serial();
      expect(fn).toHaveBeenCalledTimes(2);
    },
  );
});
