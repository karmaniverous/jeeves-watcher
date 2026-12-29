import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  commitCount,
  makeFastVcsConfig as makeConfig,
  makeTempRepo,
} from '../test/vcsRepo';
import * as untrackPending from './untrackPending';
import { VcsManager } from './VcsManager';

describe('VcsManager instance', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await makeTempRepo('vcs-instance-');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  it(
    'continues startup when a maintenance step throws',
    {
      meta: {
        harm: 'outage',
        catches:
          'A leftover in the repository keeps version control from starting.',
      },
    },
    async () => {
      const logger = pino({ level: 'silent' });
      const warnSpy = vi.spyOn(logger, 'warn');
      vi.spyOn(untrackPending, 'recoverUntrackPending').mockRejectedValueOnce(
        new Error('boom'),
      );

      const manager = new VcsManager(tempDir, makeConfig(), logger);
      await manager.start();

      expect(warnSpy).toHaveBeenCalledWith(
        expect.objectContaining({ root: tempDir }),
        'untrack.pending recovery failed',
      );
      manager.endBaseline();
      const filePath = join(tempDir, 'after-startup.txt');
      await writeFile(filePath, 'content', 'utf8');
      manager.fileChanged(filePath);
      await manager.flush();
      await manager.stop();

      expect(await commitCount(tempDir)).toBe(1);
    },
  );
});
