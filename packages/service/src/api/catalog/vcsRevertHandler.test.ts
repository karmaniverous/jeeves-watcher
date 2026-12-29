import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { execFileAsync } from '../../test/git';
import {
  makeVcsApiCoordinator,
  makeVcsApiRoot,
  serveVcsCatalog,
} from '../../test/vcsHandlers';

interface RevertBody {
  restored: number;
  files: string[];
}

describe('POST /vcs/revert', () => {
  let rootA: string;
  let app: FastifyInstance;

  beforeEach(async () => {
    rootA = await makeVcsApiRoot();
    app = await serveVcsCatalog(makeVcsApiCoordinator(rootA));
  });

  afterEach(async () => {
    await app.close();
    await rm(rootA, { recursive: true, force: true });
  });

  const revert = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/vcs/revert', payload });

  const git = (...args: string[]) => execFileAsync('git', args, { cwd: rootA });

  const head = async () => (await git('rev-parse', 'HEAD')).stdout.trim();

  /** Commit extra.txt, then delete it; returns the commit that had it. */
  const addThenDeleteExtra = async () => {
    await writeFile(join(rootA, 'extra.txt'), 'extra content', 'utf8');
    await git('add', '.');
    await git('commit', '-m', 'add extra');
    const withExtra = await head();
    await rm(join(rootA, 'extra.txt'));
    await git('add', '.');
    await git('commit', '-m', 'delete extra');
    return withExtra;
  };

  it(
    'restores file content from a past commit',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A revert reports success but leaves the file as it was.',
      },
    },
    async () => {
      const initial = await head();
      await writeFile(join(rootA, 'hello.txt'), 'modified content', 'utf8');
      await git('add', '.');
      await git('commit', '-m', 'modify hello');

      const res = await revert({ glob: rootA + '/hello.txt', commit: initial });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({
        restored: 1,
        files: [rootA + '/hello.txt'],
      });
      expect(await readFile(join(rootA, 'hello.txt'), 'utf8')).toBe(
        'hello world',
      );
    },
  );

  it(
    'restores a file that is not text byte for byte',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A revert damages every file that is not text.',
      },
    },
    async () => {
      const bytes = Buffer.from('89504e470d0a1a0afffe0080', 'hex');
      await writeFile(join(rootA, 'image.png'), bytes);
      await git('add', '.');
      await git('commit', '-m', 'add image');
      const withImage = await head();
      await rm(join(rootA, 'image.png'));

      await revert({ glob: rootA + '/image.png', commit: withImage });

      expect(await readFile(join(rootA, 'image.png'))).toEqual(bytes);
    },
  );

  it(
    'skips deleted files when existingOnly is true',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'A revert of existing files only brings back files that were deleted on purpose.',
      },
    },
    async () => {
      const withExtra = await addThenDeleteExtra();

      const res = await revert({
        glob: rootA + '/',
        commit: withExtra,
        existingOnly: true,
      });

      const body = res.json<RevertBody>();
      expect(body.restored).toBe(1);
      expect(body.files[0]).toContain('hello.txt');
    },
  );
});
