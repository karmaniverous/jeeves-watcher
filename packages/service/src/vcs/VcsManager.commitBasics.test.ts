import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { execFileAsync } from '../test/git';
import { makeFastVcsConfig as makeConfig, makeTempRepo } from '../test/vcsRepo';
import { VcsManager } from './VcsManager';

const silentLogger = pino({ level: 'silent' });

describe('VcsManager instance', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await makeTempRepo('vcs-instance-');
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  describe('stop', () => {
    it(
      'flushes pending changes on stop',
      {
        meta: {
          harm: 'data-loss',
          catches: 'Changes made just before a shutdown are never committed.',
        },
      },
      async () => {
        const manager = new VcsManager(tempDir, makeConfig(), silentLogger);
        await manager.start();
        manager.endBaseline();

        const filePath = join(tempDir, 'stop-test.txt');
        await writeFile(filePath, 'should be committed on stop', 'utf8');
        manager.fileChanged(filePath);

        await manager.stop();

        const { stdout } = await execFileAsync(
          'git',
          ['log', '--oneline', '-1'],
          { cwd: tempDir },
        );
        expect(stdout).toContain('watcher: batch');
      },
    );
  });
});
