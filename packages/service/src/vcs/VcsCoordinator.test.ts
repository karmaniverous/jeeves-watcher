import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { execFileAsync } from '../test/git';
import { stub } from '../test/stub';
import { initRepo } from './vcsBootstrap';
import { VcsCoordinator } from './VcsCoordinator';

const silentLogger = pino({ level: 'silent' });

/**
 * Count commits in the repo. Returns 0 for repos with no commits.
 */
async function commitCount(cwd: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      ['rev-list', '--count', 'HEAD'],
      { cwd },
    );
    return parseInt(stdout.trim(), 10);
  } catch {
    return 0;
  }
}

describe('VcsCoordinator', () => {
  let rootA: string;
  let rootB: string;

  beforeEach(async () => {
    rootA = await mkdtemp(join(tmpdir(), 'vcs-coord-a-'));
    rootB = await mkdtemp(join(tmpdir(), 'vcs-coord-b-'));

    // Initialize git repos
    for (const root of [rootA, rootB]) {
      await initRepo(root);
      await execFileAsync('git', ['config', 'user.email', 'test@test.com'], {
        cwd: root,
      });
      await execFileAsync('git', ['config', 'user.name', 'Test'], {
        cwd: root,
      });
    }
  });

  afterEach(async () => {
    await rm(rootA, { recursive: true, force: true });
    await rm(rootB, { recursive: true, force: true });
  });

  it(
    'commits only in the folders where version control is on',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'A folder with version control switched off is committed anyway.',
      },
    },
    async () => {
      const config = stub<JeevesWatcherConfig>({
        vcs: stub({
          enabled: true,
          commitThrottleMs: 5000,
          maxBatchSize: 1000,
        }),
        watch: {
          paths: [{ path: rootA, vcs: { enabled: false } }, rootB],
          ignored: [],
        },
      });

      const coordinator = new VcsCoordinator(config, silentLogger);
      await coordinator.start();
      for (const root of [rootA, rootB]) {
        const file = join(resolve(root), 'a.txt');
        await writeFile(file, 'content', 'utf8');
        coordinator.onFileChange(file, 'add');
      }
      await coordinator.stop();

      expect(await commitCount(rootA)).toBe(0);
      expect(await commitCount(rootB)).toBe(1);
    },
  );
});
