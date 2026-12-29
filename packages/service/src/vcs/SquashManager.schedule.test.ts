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
    'runs once a day, at the time set',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'The history is cleaned up every hour, or never.',
      },
    },
    () => {
      const { manager, runSquash } = scheduled('0 3 * * *');
      manager.start();

      vi.advanceTimersByTime(2 * 3_600_000);
      expect(runSquash).not.toHaveBeenCalled();
      vi.advanceTimersByTime(22 * 3_600_000);
      expect(runSquash).toHaveBeenCalledOnce();

      manager.stop();
    },
  );
});
