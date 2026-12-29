import { rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeTempRepo } from '../test/vcsRepo';
import type { GitTimeoutError } from './gitProcess';
import { execGit, isGitTimeout, realIndexLock } from './gitProcess';

let repo: string;

beforeEach(async () => {
  repo = await makeTempRepo('git-process-');
});

afterEach(async () => {
  vi.restoreAllMocks();
  // A killed git's grandchild (the alias below) may still hold the folder.
  await rm(repo, {
    recursive: true,
    force: true,
    maxRetries: 80,
    retryDelay: 200,
  });
});

/**
 * argv for a git call that hangs: an alias running node, which optionally
 * creates `.git/index.lock` first (as a git that took the lock would).
 */
function hangingGit(createLock: boolean): string[] {
  const script = `${createLock ? "require('fs').writeFileSync('.git/index.lock','');" : ''}setTimeout(()=>{},10000)`;
  return ['-c', `alias.hang=!node -e "${script}"`, 'hang'];
}

describe('execGit', () => {
  it(
    'kills a timed-out call, awaits its exit and removes the index.lock it created',
    {
      meta: {
        harm: 'outage',
        catches: 'A git command that hangs stops all commits.',
      },
    },
    async () => {
      // 4 s gives the child time to start and take the lock on a busy host.
      const error: unknown = await execGit(hangingGit(true), {
        cwd: repo,
        timeoutMs: 4000,
        indexLockPath: realIndexLock(repo),
      }).catch((e: unknown) => e);

      expect(isGitTimeout(error)).toBe(true);
      const timeout = error as GitTimeoutError;
      expect(timeout.exitedAt).toBeGreaterThanOrEqual(timeout.spawnedAt);
      // Killed, not left to finish its 10 s on its own.
      expect(timeout.exitedAt - timeout.spawnedAt).toBeLessThan(9000);
      expect(timeout.removedIndexLock).toBe(true);
      await expect(stat(join(repo, '.git', 'index.lock'))).rejects.toThrow();
    },
  );

  it(
    'leaves an index.lock that was there before the call',
    {
      meta: {
        harm: 'data-loss',
        catches:
          "A timed-out command removes the lock of another git at work, and both write the repository's index.",
      },
    },
    async () => {
      const lock = realIndexLock(repo);
      await writeFile(lock, '');
      const before = new Date(Date.now() - 60_000);
      await utimes(lock, before, before);

      const error: unknown = await execGit(hangingGit(false), {
        cwd: repo,
        timeoutMs: 500,
        indexLockPath: lock,
      }).catch((e: unknown) => e);

      expect(isGitTimeout(error)).toBe(true);
      await expect(stat(lock)).resolves.toBeDefined();
    },
  );
});
