import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  countCalls,
  git,
  type LogSpy,
  makeTempRepo,
  makeVcsConfig,
} from '../test/vcsRepo';
import { VcsManager } from './VcsManager';

describe('VcsManager staging (#249)', () => {
  let tempDir: string;
  let manager: VcsManager | undefined;

  /** Start a manager past baseline with spied logger methods. */
  async function startManager(): Promise<{
    info: LogSpy;
    error: LogSpy;
  }> {
    const logger = pino({ level: 'silent' });
    const info = vi.spyOn(logger, 'info');
    const error = vi.spyOn(logger, 'error');
    manager = new VcsManager(tempDir, makeVcsConfig(), logger);
    await manager.start();
    manager.endBaseline();
    return { info, error };
  }

  beforeEach(async () => {
    tempDir = await makeTempRepo('vcs-staging-');
    manager = undefined;
  });

  afterEach(async () => {
    await manager?.stop();
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('missing paths in a batch', () => {
    it(
      'drops a vanished untracked path and still commits the rest',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'One file that vanished keeps all the others from being committed.',
        },
      },
      async () => {
        const spies = await startManager();
        const real = join(tempDir, 'real.txt');
        await writeFile(real, 'real', 'utf8');
        // Never tracked, and its directory is gone too (ENOENT)
        manager?.fileChanged(join(tempDir, 'gone-dir', 'ghost.json'));
        manager?.fileChanged(real);
        await manager?.flush();

        expect(countCalls(spies.error, 'VCS commit failed')).toBe(0);
        expect(await git(tempDir, 'ls-files')).toBe('real.txt\n');
        expect(manager?.breakerState.pendingCount).toBe(0);
      },
    );
  });
});
