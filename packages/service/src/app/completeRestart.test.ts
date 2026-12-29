import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import { stub } from '../test/stub';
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

  it(
    'completing a restart clears the record once its deferred work has run, and keeps it when the app stopped first',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'The reindex of a config change runs again at every later start.',
      },
    },
    async () => {
      const record = {
        cause: 'embedding-config-changed' as const,
        at: AT.toISOString(),
        sourcesFrom: 'old',
      };
      const deps = stub<Parameters<typeof runRestartFollowUp>[1]>({
        logger: stub(logger),
      });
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
    },
  );
});
