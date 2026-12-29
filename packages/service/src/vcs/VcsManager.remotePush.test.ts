import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  type DroppingRemote,
  startDroppingRemote,
} from '../test/droppingRemote';
import { execFileAsync } from '../test/git';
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

  describe('remote push', () => {
    let bareRemote: string;
    // Local https remote that drops connections at once: failing pushes need
    // no network and can never reach a credential prompt.
    let droppingRemote: DroppingRemote;

    beforeEach(async () => {
      bareRemote = await mkdtemp(join(tmpdir(), 'vcs-bare-'));
      await execFileAsync('git', ['init', '--bare'], { cwd: bareRemote });
      droppingRemote = await startDroppingRemote();
    });

    afterEach(async () => {
      await droppingRemote.close();
      await rm(bareRemote, { recursive: true, force: true });
    });

    it(
      'records push error on failure without blocking commits',
      {
        meta: {
          harm: 'silent-failure',
          catches:
            'A failed push shows nowhere, so the remote copy goes out of date.',
        },
      },
      async () => {
        const logger = pino({ level: 'silent' });
        const manager = new VcsManager(
          tempDir,
          makeConfig(),
          logger,
          undefined,
          droppingRemote.url('/nonexistent/repo.git'),
        );
        await manager.start();

        const filePath = join(tempDir, 'push-fail.txt');
        await writeFile(filePath, 'will fail push', 'utf8');
        manager.fileChanged(filePath);

        await manager.flush();

        // Commit should still succeed
        expect(await commitCount(tempDir)).toBe(1);
        expect(manager.lastPushTime).toBeNull();
        expect(manager.pushErrors).toHaveLength(1);
        expect(manager.pushErrors[0].timestamp).toBeDefined();
        expect(manager.pushErrors[0].message).toBeTruthy();
      },
    );
  });
});
