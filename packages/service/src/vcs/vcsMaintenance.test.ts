import { mkdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { commitAll, makeTempRepo } from '../test/vcsRepo';
import { sweepTempFiles } from './tempFiles';

let repo: string;

/** Create a temp object file, optionally backdated by `ageMs`. */
async function tempFile(rel: string, ageMs = 0): Promise<string> {
  const path = join(repo, '.git', 'objects', rel);
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, 'partial');
  if (ageMs > 0) {
    const when = new Date(Date.now() - ageMs);
    await utimes(path, when, when);
  }
  return path;
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

beforeEach(async () => {
  repo = await makeTempRepo('vcs-maint-');
  await writeFile(join(repo, 'a.md'), 'a');
  await commitAll(repo, 'seed');
});

afterEach(async () => {
  vi.useRealTimers();
  await rm(repo, { recursive: true, force: true });
});

describe('temp files (D66)', () => {
  it(
    'sweeps entries untouched for over an hour and keeps fresh ones',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The clean-up deletes the temporary files of a git command that is still running.',
      },
    },
    async () => {
      const stale = await tempFile('pack/tmp_pack_old', 2 * 3_600_000);
      const fresh = await tempFile('pack/tmp_pack_new');

      expect(await sweepTempFiles(repo)).toEqual([stale]);
      expect(await exists(fresh)).toBe(true);
    },
  );
});
