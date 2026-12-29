import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { execFileAsync } from '../test/git';
import {
  commitCount,
  createCommit,
  initTestRepo,
  makeRetention,
  makeSquashManager,
} from '../test/squashRepo';
import { git } from '../test/vcsRepo';

const silentLogger = pino({ level: 'silent' });

describe('SquashManager.runSquash', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'vcs-squash-'));
    await initTestRepo(tempDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it(
    'keeps as many of the latest versions as configured',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The nightly clean-up keeps one version fewer than configured.',
      },
    },
    async () => {
      const date = new Date(Date.now() - 86400000).toISOString();
      for (const content of ['1', '2', '3', '4']) {
        await createCommit(tempDir, 'file.txt', content, date);
      }
      const result = await makeSquashManager(
        tempDir,
        makeRetention({ maxVersions: 3 }),
        silentLogger,
      ).runSquash();
      expect(result).toEqual({
        squashed: true,
        commitsRemoved: 1,
        commitsRetained: 3,
      });
    },
  );

  it(
    'produces correct commit structure (1 baseline + N recent)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The nightly clean-up removes versions that should be kept, or overwrites their dates and messages.',
      },
    },
    async () => {
      const now = new Date();
      // Create 5 commits: 3 old (beyond retention), 2 recent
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
        new Date(now.getTime() - 40 * 86400000).toISOString(),
      );
      await createCommit(
        tempDir,
        'file4.txt',
        'd',
        new Date(now.getTime() - 5 * 86400000).toISOString(),
      );
      await createCommit(
        tempDir,
        'file5.txt',
        'e',
        new Date(now.getTime() - 1 * 86400000).toISOString(),
      );

      await git(tempDir, 'commit', '--amend', '-m', 'subject', '-m', 'body');

      expect(await commitCount(tempDir)).toBe(5);

      const manager = makeSquashManager(
        tempDir,
        makeRetention({ maxAgeDays: 30, maxVersions: 100 }),
        silentLogger,
      );

      const kept = () => git(tempDir, 'log', '-2', '--format=%aI %cI %an %B');
      const before = await kept();

      const result = await manager.runSquash();

      expect(result.squashed).toBe(true);
      expect(result.commitsRemoved).toBe(3);
      expect(result.commitsRetained).toBe(2);

      expect(await kept()).toBe(before);

      // Should now have 1 baseline + 2 retained = 3 commits
      expect(await commitCount(tempDir)).toBe(3);

      // First commit should be the baseline
      const { stdout: logOut } = await execFileAsync(
        'git',
        ['log', '--oneline', '--reverse'],
        { cwd: tempDir },
      );
      const lines = logOut.trim().split('\n');
      expect(lines[0]).toContain('historical baseline');

      // All files should still be present
      const { stdout: lsOut } = await execFileAsync(
        'git',
        ['ls-tree', '--name-only', 'HEAD'],
        { cwd: tempDir },
      );
      expect(lsOut).toContain('file1.txt');
      expect(lsOut).toContain('file5.txt');
    },
  );
});
