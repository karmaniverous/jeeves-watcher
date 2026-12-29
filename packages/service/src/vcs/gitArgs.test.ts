import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { VcsConfig } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { execFileAsync as testExec } from '../test/git';
import { initRepo } from './vcsBootstrap';
import { VcsManager } from './VcsManager';

const silentLogger = pino({ level: 'silent' });

const vcsConfig: VcsConfig = {
  enabled: true,
  commitThrottleMs: 60000,
  maxBatchSize: 1000,
  staleLockThresholdMs: 60000,
  maxConsecutiveFailures: 5,
  circuitBreakerCooldownMs: 300000,
  branch: 'master',
};

describe('VcsManager on Windows (#249)', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'vcs-argv-'));
    await initRepo(tempDir);
    await testExec('git', ['config', 'user.email', 'test@test.com'], {
      cwd: tempDir,
    });
    await testExec('git', ['config', 'user.name', 'Test'], { cwd: tempDir });
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it.runIf(process.platform === 'win32')(
    'commits a path longer than MAX_PATH on Windows',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'On Windows a file with a long path is never committed.',
      },
    },
    async () => {
      // Hermetic test env ignores system/global config, so core.longpaths is
      // only on because the watcher passes it.
      let dir = tempDir;
      while (dir.length < 240) dir = join(dir, 'a-rather-long-directory-name');
      await mkdir(dir, { recursive: true });
      const file = join(dir, 'a-long-file-name-to-exceed-max-path.txt');
      expect(file.length).toBeGreaterThan(260);
      await writeFile(file, 'long', 'utf8');

      const manager = new VcsManager(tempDir, vcsConfig, silentLogger);
      await manager.start();
      manager.fileChanged(file);
      await manager.flush();
      await manager.stop();

      expect(manager.breakerState.consecutiveFailures).toBe(0);
      const { stdout } = await testExec(
        'git',
        ['-c', 'core.longpaths=true', 'ls-files'],
        { cwd: tempDir },
      );
      expect(stdout).toContain('a-long-file-name-to-exceed-max-path.txt');
    },
  );
});
