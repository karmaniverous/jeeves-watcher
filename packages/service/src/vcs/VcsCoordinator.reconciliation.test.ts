import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { stub } from '../test/stub';
import { commitAll, commitCount, git, makeTempRepo } from '../test/vcsRepo';
import { VcsCoordinator } from './VcsCoordinator';

const silentLogger = pino({ level: 'silent' });

function makeConfig(
  paths: string[],
  ignored: string[] = [],
): JeevesWatcherConfig {
  return stub<JeevesWatcherConfig>({
    vcs: stub({ enabled: true, commitThrottleMs: 60000, maxBatchSize: 1000 }),
    watch: { paths, ignored },
  });
}

async function seed(files: string[]): Promise<void> {
  for (const f of files) {
    await mkdir(resolve(f, '..'), { recursive: true });
    await writeFile(f, 'x', 'utf8');
  }
}

describe('VcsCoordinator startup deletion reconciliation (#249)', () => {
  let root: string;

  beforeEach(async () => {
    root = resolve(await makeTempRepo('vcs-coord-recon-'));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it(
    'commits in-scope deletions and leaves out-of-glob and ignored deletions',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "A start records files as deleted that were never the watcher's to commit.",
      },
    },
    async () => {
      const inScope = join(root, 'sub', 'gone.txt');
      const outOfGlob = join(root, 'gone.md');
      const ignoredFile = join(root, 'sub', 'ignored', 'gone.txt');
      const survivor = join(root, 'keep.txt');
      await seed([inScope, outOfGlob, ignoredFile, survivor]);
      await commitAll(root, 'initial');
      // Deleted while the watcher was not running
      for (const f of [inScope, outOfGlob, ignoredFile]) await rm(f);

      const coordinator = new VcsCoordinator(
        makeConfig([`${root}/**/*.txt`], ['**/ignored/**']),
        silentLogger,
      );
      await coordinator.start();
      // The initial scan emits only `add` for surviving files
      coordinator.onFileChange(survivor, 'add');
      await coordinator.onInitialScanComplete();
      await coordinator.stop();

      expect(await commitCount(root)).toBe(2);
      expect(await git(root, 'log', '-1', '--format=%s')).toContain(
        'baseline:',
      );
      const tracked = await git(root, 'ls-files');
      expect(tracked).not.toContain('sub/gone.txt');
      expect(tracked).toContain('gone.md');
      expect(tracked).toContain('sub/ignored/gone.txt');
      expect(tracked).toContain('keep.txt');
    },
  );
});
