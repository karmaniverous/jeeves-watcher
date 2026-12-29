import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { VcsConfig } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  breakCommits,
  commitCount,
  countCalls,
  fixCommits,
  git,
  type LogSpy,
  makeTempRepo,
  makeVcsConfig,
} from '../test/vcsRepo';
import { waitFor } from '../test/waitFor';
import { VcsManager } from './VcsManager';

describe('VcsManager failure handling (#249)', () => {
  let tempDir: string;
  let manager: VcsManager | undefined;

  async function startManager(
    overrides: Partial<VcsConfig> = {},
  ): Promise<LogSpy> {
    const logger = pino({ level: 'silent' });
    const error = vi.spyOn(logger, 'error');
    manager = new VcsManager(tempDir, makeVcsConfig(overrides), logger);
    await manager.start();
    manager.endBaseline();
    return error;
  }

  /** Write files and report them to the manager. */
  async function change(names: string[]): Promise<void> {
    for (const name of names) {
      const p = join(tempDir, name);
      await writeFile(p, name, 'utf8');
      manager?.fileChanged(p);
    }
  }

  beforeEach(async () => {
    tempDir = await makeTempRepo('vcs-breaker-');
    manager = undefined;
  });

  afterEach(async () => {
    await manager?.stop();
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('circuit breaker', () => {
    it(
      'retains work on trip and recovers after cooldown without a new file event',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'After an outage the changes made meanwhile are never committed.',
        },
      },
      async () => {
        await breakCommits(tempDir);
        const error = await startManager({
          maxConsecutiveFailures: 2,
          circuitBreakerCooldownMs: 1000,
        });

        await change(['cb.txt']);
        await manager?.flush(); // fail 1
        await manager?.flush(); // fail 2 → trips

        expect(manager?.breakerState).toMatchObject({
          consecutiveFailures: 2,
          tripped: true,
          pendingCount: 1,
        });
        expect(countCalls(error, 'circuit breaker tripped')).toBe(1);

        // A change during the cooldown is held back, not dropped.
        await change(['meanwhile.txt']);
        await manager?.flush();

        // Fix the cause. No new file event: the cooldown timer must retry.
        await fixCommits(tempDir);
        await waitFor(async () => (await commitCount(tempDir)) === 1);
        await manager?.flush();

        expect(manager?.breakerState).toEqual({
          consecutiveFailures: 0,
          tripped: false,
          trippedAt: null,
          lastError: null,
          pendingCount: 0,
        });
        expect((await git(tempDir, 'ls-files')).split('\n')).toEqual([
          'cb.txt',
          'meanwhile.txt',
          '',
        ]);
      },
    );
  });
});
