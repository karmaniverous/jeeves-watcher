import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeRetention } from '../test/squashRepo';
import { makeVcsConfig } from '../test/vcsRepo';
import { SquashManager } from './SquashManager';
import { VcsManager } from './VcsManager';

// The other work of a start, which runs git.
vi.mock('./vcsMaintenance', () => ({
  runStartupMaintenance: () => Promise.resolve(),
  sweepOnSchedule: () => undefined,
}));

const silentLogger = pino({ level: 'silent' });

function scheduled(squashCron: string) {
  const manager = new VcsManager(
    '/not/used',
    makeVcsConfig({ retention: makeRetention({ squashCron }) }),
    silentLogger,
  );
  const runSquash = vi
    .spyOn(SquashManager.prototype, 'runSquash')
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
    vi.restoreAllMocks();
  });

  it(
    'runs once a day, at the time set',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'The history is never cleaned up, or not at the time set.',
      },
    },
    async () => {
      const { manager, runSquash } = scheduled('0 3 * * *');
      await manager.start();

      vi.advanceTimersByTime(179 * 60_000); // 02:59:30
      expect(runSquash).not.toHaveBeenCalled();
      vi.advanceTimersByTime(60_000);
      expect(runSquash).toHaveBeenCalledOnce();
      vi.advanceTimersByTime(20 * 3_600_000);
      expect(runSquash).toHaveBeenCalledOnce();

      await manager.stop();
    },
  );
});
