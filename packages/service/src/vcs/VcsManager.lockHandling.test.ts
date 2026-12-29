import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  commitCount,
  makeFastVcsConfig as makeConfig,
  makeTempRepo,
} from '../test/vcsRepo';
import { VcsManager } from './VcsManager';

describe('VcsManager instance', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await makeTempRepo('vcs-instance-');
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('stale lock detection', () => {
    it(
      'force-removes a stale lock file before commit',
      {
        meta: {
          harm: 'outage',
          catches:
            'A lock file left behind by a crash stops all commits for good.',
        },
      },
      async () => {
        const logger = pino({ level: 'silent' });
        const warnSpy = vi.spyOn(logger, 'warn');

        const config = makeConfig({ staleLockThresholdMs: 5000 });
        const manager = new VcsManager(tempDir, config, logger);
        await manager.start();
        manager.endBaseline();

        // Create a stale lock file with old mtime
        const lockPath = join(tempDir, '.git', 'index.lock');
        await writeFile(lockPath, '', 'utf8');
        const oldTime = new Date(Date.now() - 10000);
        const { utimes } = await import('node:fs/promises');
        await utimes(lockPath, oldTime, oldTime);

        const filePath = join(tempDir, 'stale-lock.txt');
        await writeFile(filePath, 'content', 'utf8');
        manager.fileChanged(filePath);

        await manager.flush();

        // Should have removed the stale lock and committed
        expect(warnSpy).toHaveBeenCalledWith(
          expect.objectContaining({ root: tempDir }),
          'Removed stale index.lock',
        );
        expect(await commitCount(tempDir)).toBe(1);
      },
    );

    it(
      'does NOT remove a fresh lock file',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'The lock of a running git command is removed, so two of them write to the repository at once.',
        },
      },
      async () => {
        const logger = pino({ level: 'silent' });
        const errorSpy = vi.spyOn(logger, 'error');

        const config = makeConfig({ staleLockThresholdMs: 60000 });
        const manager = new VcsManager(tempDir, config, logger);
        await manager.start();

        // Create a fresh lock file (mtime = now)
        const lockPath = join(tempDir, '.git', 'index.lock');
        await writeFile(lockPath, '', 'utf8');

        const filePath = join(tempDir, 'fresh-lock.txt');
        await writeFile(filePath, 'content', 'utf8');
        manager.fileChanged(filePath);

        await manager.flush();

        // Should have failed (lock not removed) and logged error
        expect(errorSpy).toHaveBeenCalledWith(
          expect.objectContaining({ root: tempDir }),
          'VCS commit failed',
        );

        await rm(lockPath, { force: true });
      },
    );
  });
});
