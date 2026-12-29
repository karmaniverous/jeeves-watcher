import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import { stub } from '../test/stub';
import { eventually } from '../test/waitFor';
import { RESTART_EXIT_CODE } from '../watcher/changeSource/restart';
import {
  createProcessRestarter,
  readRestartRecord,
  RESTART_RECORD_FILE,
  resumeAfterRestart,
} from './processRestarter';

const AT = new Date('2026-11-05T16:00:00.000Z');

/**
 * The graceful stop's deadline (ms). Beyond how long a test waits, so the exit
 * a test waits for is the one after the stop, not the deadline's.
 */
const DEADLINE_MS = 60_000;

describe('process restarter (D196)', () => {
  let stateDir: string;
  let logger: ReturnType<typeof createMockLogger>;
  const recordPath = () => join(stateDir, RESTART_RECORD_FILE);

  beforeEach(() => {
    stateDir = mkdtempSync(join(tmpdir(), 'jeeves-watcher-restart-'));
    logger = createMockLogger();
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(stateDir, { recursive: true, force: true });
  });

  /** A restarter over the temp dir whose stop is `stop`. */
  function restarter(stop: () => Promise<void>, exit = vi.fn()) {
    return {
      exit,
      restarter: createProcessRestarter({
        stateDir,
        logger: () => stub(logger),
        stop,
        deadlineMs: DEADLINE_MS,
        exit,
        now: () => AT,
      }),
    };
  }

  it(
    'exits at the deadline when the graceful stop hangs, and only once',
    {
      meta: {
        harm: 'outage',
        catches:
          'A restart whose shutdown hangs leaves the service dead but not gone.',
      },
    },
    async () => {
      vi.useFakeTimers();
      let finishStop: () => void = () => undefined;
      const { exit, restarter: r } = restarter(
        () => new Promise<void>((resolve) => (finishStop = resolve)),
      );
      r.restart({ cause: 'root-gone' });
      await vi.advanceTimersByTimeAsync(DEADLINE_MS - 1);
      expect(exit).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(exit).toHaveBeenCalledExactlyOnceWith(RESTART_EXIT_CODE);
      expect(logger.error).toHaveBeenCalledWith(
        { deadlineMs: DEADLINE_MS },
        expect.stringContaining('did not finish in time'),
      );
      finishStop();
      await vi.advanceTimersByTimeAsync(0);
      expect(exit).toHaveBeenCalledOnce();
    },
  );

  it(
    'still stops and exits when the record cannot be written, and before the logger exists',
    {
      meta: {
        harm: 'outage',
        catches: 'A full disk keeps the service from restarting.',
      },
    },
    async () => {
      const file = join(stateDir, 'not-a-dir');
      writeFileSync(file, '');
      const exit = vi.fn();
      createProcessRestarter({
        stateDir: file,
        logger: () => stub(logger),
        stop: () => Promise.resolve(),
        deadlineMs: DEADLINE_MS,
        exit,
      }).restart({ cause: 'root-gone' });
      const early = vi.fn();
      createProcessRestarter({
        stateDir,
        logger: () => undefined,
        stop: () => Promise.resolve(),
        deadlineMs: DEADLINE_MS,
        exit: early,
      }).restart({ cause: 'root-gone' });
      await eventually(() => {
        expect(exit).toHaveBeenCalledWith(RESTART_EXIT_CODE);
        expect(early).toHaveBeenCalledWith(RESTART_EXIT_CODE);
      });
      expect(logger.error).toHaveBeenCalledWith(
        expect.anything(),
        'Could not write the restart record',
      );
    },
  );

  it(
    'a start resumes from the record and keeps it until the start succeeded',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A start that fails, or restarts again, after a restart loses the reindex it owed.',
      },
    },
    () => {
      const record = {
        cause: 'root-gone',
        at: AT.toISOString(),
        reindex: 'issues',
      };
      writeFileSync(recordPath(), JSON.stringify(record));
      const health = { recordRestart: vi.fn() };
      expect(resumeAfterRestart(stateDir, stub(logger), health)).toEqual(
        record,
      );
      expect(health.recordRestart).toHaveBeenCalledExactlyOnceWith(record);
      expect(logger.info).toHaveBeenCalledWith(
        record,
        'Started after an exit for a restart (D196)',
      );
      // A refused start leaves it for the next one.
      expect(existsSync(recordPath())).toBe(true);
      expect(resumeAfterRestart(stateDir, stub(logger), health)).toEqual(
        record,
      );
      restarter(() => Promise.resolve()).restarter.restart({
        cause: 'root-gone',
      });
      expect(readRestartRecord(stateDir, stub(logger))).toHaveProperty(
        'reindex',
        'issues',
      );
    },
  );

  it(
    'ignores and removes an unreadable record, including a scope a reload cannot defer',
    {
      meta: {
        harm: 'outage',
        catches: 'A damaged restart record keeps the service from starting.',
      },
    },
    () => {
      for (const text of [
        '{"cause":"crash"}',
        `{"cause":"root-gone","at":"x","reindex":"prune"}`,
      ]) {
        writeFileSync(recordPath(), text);
        expect(readRestartRecord(stateDir, stub(logger))).toBeUndefined();
        expect(existsSync(recordPath())).toBe(false);
      }
      expect(logger.warn).toHaveBeenCalledWith(
        expect.anything(),
        'Ignored an unreadable restart record',
      );
    },
  );
});
