import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { execFileAsync } from '../test/git';
import {
  createCommit,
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
  tempDir = await mkdtemp(join(tmpdir(), 'squash-plumbing-'));
  await initTestRepo(tempDir);
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe('SquashManager plumbing rewrite (D166)', () => {
  it(
    'changes nothing when a foreign commit moves the branch mid-squash',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A commit made while the history is being cleaned up is lost.',
      },
    },
    async () => {
      await createSquashableHistory(tempDir);
      let foreign = '';
      const manager = makeSquashManager(
        tempDir,
        makeRetention(),
        silentLogger,
        {
          hooks: {
            beforeUpdateRef: async () => {
              foreign = await createCommit(tempDir, 'foreign.txt', 'f');
            },
          },
        },
      );

      const result = await manager.runSquash();

      expect(result).toEqual({
        squashed: false,
        error: 'Squash skipped: the branch moved during the squash',
      });
      expect(await git('rev-parse', 'master')).toBe(foreign);
    },
  );

  it(
    'moves no ref when the tree check fails',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A clean-up that went wrong replaces the history anyway.',
      },
    },
    async () => {
      await createSquashableHistory(tempDir);
      const tip = await git('rev-parse', 'HEAD');
      const manager = makeSquashManager(
        tempDir,
        makeRetention(),
        silentLogger,
        {
          hooks: { rebuiltTip: () => git('rev-parse', 'HEAD~1') },
        },
      );

      const result = await manager.runSquash();

      expect(result).toEqual({
        squashed: false,
        error: 'Squash stopped: rebuilt tree differs from the branch tip',
      });
      expect(await git('rev-parse', 'master')).toBe(tip);
    },
  );
});
