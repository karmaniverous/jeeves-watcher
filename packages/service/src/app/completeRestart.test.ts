/**
 * @module app/completeRestart.test
 * Completing a restart (D196, 0.24.0 Design 10): a record with deferred work is cleared only once the follow-up has run to the end; kept when the app stopped first or the follow-up failed; a record without deferred work is cleared at once with no follow-up. Temp state dir, mocked follow-up.
 */

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import { eventually } from '../test/waitFor';
import { completeRestart } from './completeRestart';
import { RESTART_RECORD_FILE } from './processRestarter';
import { runRestartFollowUp } from './restartFollowUp';

vi.mock('./restartFollowUp', () => ({
  runRestartFollowUp: vi.fn().mockResolvedValue(true),
}));

const AT = new Date('2026-11-05T16:00:00.000Z');

describe('completeRestart', () => {
  let stateDir: string;
  let logger: ReturnType<typeof createMockLogger>;
  const recordPath = () => join(stateDir, RESTART_RECORD_FILE);

  beforeEach(() => {
    stateDir = mkdtempSync(join(tmpdir(), 'jeeves-watcher-complete-'));
    logger = createMockLogger();
  });

  afterEach(() => {
    rmSync(stateDir, { recursive: true, force: true });
  });

  it('completing a restart clears the record once its deferred work has run, and keeps it when the app stopped first', async () => {
    const record = {
      cause: 'embedding-config-changed' as const,
      at: AT.toISOString(),
      sourcesFrom: 'old',
    };
    const deps = { logger } as never;
    let finish: (done: boolean) => void = () => undefined;
    vi.mocked(runRestartFollowUp).mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );
    writeFileSync(recordPath(), JSON.stringify(record));
    completeRestart(stateDir, record, deps);
    expect(runRestartFollowUp).toHaveBeenCalledExactlyOnceWith(record, deps);
    expect(existsSync(recordPath())).toBe(true);
    finish(true);
    await eventually(() => {
      expect(existsSync(recordPath())).toBe(false);
    });

    vi.mocked(runRestartFollowUp).mockResolvedValueOnce(false);
    writeFileSync(recordPath(), JSON.stringify(record));
    completeRestart(stateDir, record, deps);
    await eventually(() => {
      expect(logger.info).toHaveBeenCalledWith(
        expect.stringContaining('the next start resumes it'),
      );
    });
    expect(existsSync(recordPath())).toBe(true);

    vi.mocked(runRestartFollowUp).mockRejectedValueOnce(new Error('boom'));
    completeRestart(stateDir, record, deps);
    await eventually(() => {
      expect(logger.error).toHaveBeenCalledWith(
        expect.anything(),
        'Deferred restart work failed; the next start resumes it',
      );
    });
    expect(existsSync(recordPath())).toBe(true);
  });

  it('a record without deferred work is cleared at once, with no follow-up', () => {
    const record = { cause: 'root-gone' as const, at: AT.toISOString() };
    writeFileSync(recordPath(), JSON.stringify(record));
    vi.mocked(runRestartFollowUp).mockClear();
    completeRestart(stateDir, record, { logger } as never);
    expect(existsSync(recordPath())).toBe(false);
    expect(runRestartFollowUp).not.toHaveBeenCalled();
  });
});
