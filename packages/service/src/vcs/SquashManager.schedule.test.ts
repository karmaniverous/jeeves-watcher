import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRetention, makeSquashManager } from '../test/squashRepo';

const silentLogger = pino({ level: 'silent' });

function scheduled(squashCron: string) {
  const manager = makeSquashManager(
    '/not/used',
    makeRetention({ squashCron }),
    silentLogger,
  );
  const runSquash = vi
    .spyOn(manager, 'runSquash')
    .mockResolvedValue({ squashed: false });
  return { manager, runSquash };
}

describe('SquashManager scheduler', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2024, 0, 1, 0, 0, 30)); // 00:00:30
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'does not run when the cron does not match',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'The history is cleaned up at the wrong time, many times a day.',
      },
    },
    () => {
      const { manager, runSquash } = scheduled('0 3 * * *'); // 03:00 only
      manager.start();

      vi.advanceTimersByTime(10 * 60_000);
      expect(runSquash).not.toHaveBeenCalled();

      manager.stop();
    },
  );
});
