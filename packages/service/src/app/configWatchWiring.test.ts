import { describe, expect, it, vi } from 'vitest';

import { oneAtATime } from './configWatchWiring';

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

  it(
    'runs once more for the changes made while it ran',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A config saved while the last one is being applied is never read.',
      },
    },
    async () => {
      const finish: (() => void)[] = [];
      const fn = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finish.push(resolve);
          }),
      );
      const { run } = oneAtATime(fn);
      const done = run();
      void run();
      void run();
      expect(fn).toHaveBeenCalledOnce();

      finish[0]();
      await vi.waitFor(() => {
        expect(fn).toHaveBeenCalledTimes(2);
      });
      finish[1]();
      await done;
      expect(fn).toHaveBeenCalledTimes(2);
    },
  );
});
