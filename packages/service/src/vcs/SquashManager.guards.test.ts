import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { execFileAsync } from '../test/git';
import {
  commitCount,
  createSquashableHistory,
  initTestRepo,
  makeRetention,
  makeSquashManager,
} from '../test/squashRepo';

const silentLogger = pino({ level: 'silent' });

let tempDir: string;

async function git(...args: string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, { cwd: tempDir });
  return stdout.trim();
}

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), 'squash-guard-'));
  await initTestRepo(tempDir);
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe('SquashManager guards', () => {
  it.each(['sequencer', 'rebase-merge', 'rebase-apply'])(
    'refuses with an in-progress operation (.git/%s)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "The nightly clean-up of the history rewrites it in the middle of someone's rebase or merge.",
      },
    },
    async (marker) => {
      await createSquashableHistory(tempDir);
      await mkdir(join(tempDir, '.git', marker));
      const logger = pino({ level: 'silent' });
      const errorSpy = vi.spyOn(logger, 'error');

      const result = await makeSquashManager(
        tempDir,
        makeRetention(),
        logger,
      ).runSquash();

      expect(result).toEqual({
        squashed: false,
        error: `Squash refused: in-progress git operation detected (.git/${marker})`,
      });
      expect(errorSpy).toHaveBeenCalledWith(
        expect.objectContaining({ root: tempDir, marker }),
        expect.stringContaining('Squash refused'),
      );
      expect(await commitCount(tempDir)).toBe(3);
    },
  );

  it(
    'refuses when HEAD is not on the configured branch, moving nothing',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The nightly clean-up rewrites a branch somebody else is working on.',
      },
    },
    async () => {
      await createSquashableHistory(tempDir);
      const tip = await git('rev-parse', 'HEAD');
      await git('checkout', '-q', '-b', 'other');

      const result = await makeSquashManager(
        tempDir,
        makeRetention(),
        silentLogger,
      ).runSquash();

      expect(result).toEqual({
        squashed: false,
        error: 'Squash refused: HEAD is not on master',
      });
      expect(await git('rev-parse', 'master')).toBe(tip);
    },
  );

  it(
    'squashes a dirty tree and leaves the working tree and index as they were',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The nightly clean-up changes files that are not committed yet.',
      },
    },
    async () => {
      await createSquashableHistory(tempDir);
      const dirty = join(tempDir, 'file3.txt');
      await writeFile(dirty, 'uncommitted edit', 'utf8');
      await writeFile(join(tempDir, 'file1.txt'), 'staged edit', 'utf8');
      await git('add', 'file1.txt');
      await writeFile(join(tempDir, 'untracked.pdf'), 'not tracked', 'utf8');
      const statusBefore = await git('status', '--porcelain');

      const result = await makeSquashManager(
        tempDir,
        makeRetention(),
        silentLogger,
      ).runSquash();

      expect(result).toEqual({
        squashed: true,
        commitsRemoved: 2,
        commitsRetained: 1,
      });
      expect(await readFile(dirty, 'utf8')).toBe('uncommitted edit');
      expect(await git('status', '--porcelain')).toBe(statusBefore);
      expect(await git('diff', '--cached', '--name-only')).toBe('file1.txt');
      expect(await git('rev-parse', '--abbrev-ref', 'HEAD')).toBe('master');
    },
  );
});
