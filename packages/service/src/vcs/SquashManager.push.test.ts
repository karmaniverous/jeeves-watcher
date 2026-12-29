import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { execFileAsync } from '../test/git';
import { createCommit, initTestRepo, makeRetention } from '../test/squashRepo';
import { makeVcsConfig } from '../test/vcsRepo';
import * as gitNetwork from './gitNetwork';
import { VcsManager } from './VcsManager';

const silentLogger = pino({ level: 'silent' });

describe('SquashManager.runSquash', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'vcs-squash-'));
    await initTestRepo(tempDir);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(tempDir, { recursive: true, force: true });
  });

  it(
    'force pushes after squash when remote configured',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'After the nightly clean-up the remote copy no longer gets any changes.',
      },
    },
    async () => {
      // Create a bare remote
      const bareRemote = await mkdtemp(join(tmpdir(), 'vcs-bare-squash-'));
      await execFileAsync('git', ['init', '--bare'], { cwd: bareRemote });

      const now = new Date();
      await createCommit(
        tempDir,
        'file1.txt',
        'a',
        new Date(now.getTime() - 60 * 86400000).toISOString(),
      );
      await createCommit(
        tempDir,
        'file2.txt',
        'b',
        new Date(now.getTime() - 50 * 86400000).toISOString(),
      );
      await createCommit(
        tempDir,
        'file3.txt',
        'c',
        new Date(now.getTime() - 1 * 86400000).toISOString(),
      );

      // Push initial history to remote
      const remoteUrl = bareRemote.replace(/\\/g, '/');
      await execFileAsync(
        'git',
        ['push', remoteUrl, 'HEAD:refs/heads/master'],
        {
          cwd: tempDir,
        },
      );

      const manager = new VcsManager(
        tempDir,
        makeVcsConfig({ retention: makeRetention() }),
        silentLogger,
        undefined,
        remoteUrl,
        'token',
      );
      const push = vi.spyOn(gitNetwork, 'gitPushNonInteractive');

      const result = await manager.runSquash();
      expect(result?.squashed).toBe(true);
      // A private remote refuses a push without it.
      expect(push).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ accessToken: 'token' }),
      );

      // Verify remote was force-pushed (commit count changed)
      const { stdout: remoteLog } = await execFileAsync(
        'git',
        ['rev-list', '--count', 'HEAD'],
        { cwd: bareRemote },
      );
      // Should have 1 baseline + 1 retained = 2
      expect(parseInt(remoteLog.trim(), 10)).toBe(2);

      await rm(bareRemote, { recursive: true, force: true });
    },
  );
});
