import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  makeVcsApiCoordinator,
  makeVcsApiRoot,
  serveVcsCatalog,
} from '../../test/vcsHandlers';
import { git } from '../../test/vcsRepo';

let root: string;
let app: FastifyInstance;

const g = async (...args: string[]) => (await git(root, ...args)).trim();
const lines = (text: string) => text.split('\n').filter(Boolean).sort();
const tracked = async () => lines(await g('ls-files'));
const inHead = async () =>
  lines(await g('ls-tree', '-r', '--name-only', 'HEAD'));

async function put(files: Record<string, string>): Promise<void> {
  for (const [name, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, name)), { recursive: true });
    await writeFile(join(root, name), content, 'utf8');
  }
}

async function seed(files: Record<string, string>): Promise<void> {
  await put(files);
  await g('add', '-A');
  await g('commit', '-q', '-m', 'seed');
}

const exclude = (payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/vcs/exclude', payload });

beforeEach(async () => {
  root = await makeVcsApiRoot();
  app = await serveVcsCatalog(makeVcsApiCoordinator(root));
});

afterEach(async () => {
  await app.close();
  await rm(root, { recursive: true, force: true });
});

describe('POST /vcs/exclude untracking', () => {
  it(
    'untracks matching files in one commit, keeping them on disk and an unrelated staged entry',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Excluding a file from version control deletes it from the disk.',
      },
    },
    async () => {
      await seed({ 'a.log': 'a', 'sub/b.log': 'b', 'keep.md': 'k' });
      await put({ 'keep.md': 'staged edit' });
      await g('add', 'keep.md');
      const before = await g('rev-parse', 'HEAD');

      const res = await exclude({ glob: root + '/**/*.log' });

      expect(res.json()).toMatchObject({ action: 'added', untracked: 2 });
      expect(await g('rev-parse', 'HEAD~1')).toBe(before);
      expect(await g('log', '-1', '--format=%s')).toBe(
        'Untrack 2 files matching /**/*.log',
      );
      expect(await inHead()).toEqual(['hello.txt', 'keep.md']);
      expect(await tracked()).toEqual(['hello.txt', 'keep.md']);
      expect(await g('diff', '--cached', '--name-only')).toBe('keep.md');
      expect(await readFile(join(root, 'sub', 'b.log'), 'utf8')).toBe('b');
      expect(await g('check-ignore', 'sub/b.log')).toBe('sub/b.log');
    },
  );

  it(
    'untracks only a[1].md for an escaped pattern; a1.md stays (D116)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Excluding one file also takes files with a similar name out of version control.',
      },
    },
    async () => {
      await seed({ 'a[1].md': 'x', 'a1.md': 'y' });

      const res = await exclude({ glob: root + '/a\\[1\\].md' });

      expect(res.json()).toMatchObject({ untracked: 1 });
      expect(await tracked()).toEqual(['a1.md', 'hello.txt']);
    },
  );
});
