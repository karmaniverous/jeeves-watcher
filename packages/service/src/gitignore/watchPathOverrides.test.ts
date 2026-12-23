/**
 * @module gitignore/watchPathOverrides.test
 * `gitignoreFilterFor` on a real repository tree: a path's `respectGitignore` overrides the inherited one for the files it matches only, `watch.ignored` still wins, and every reindex listing (full, rules, path) sees the same files.
 */

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PathNotWatched } from '../api/errors';
import { listScopeFiles } from '../api/reindexFileScopes';
import type { ExecuteReindexDeps } from '../api/reindexTypes';
import type { WatchConfig } from '../config/types';
import { makeWatchConfig } from '../test/watchConfig';
import { normalizeSlashes } from '../util/normalizeSlashes';
import { gitignoreFilterFor } from './watchPathOverrides';

const GUIDE = 'node_modules/core/guides/config.md';
const NESTED = 'node_modules/core/guides/node_modules/dep/dep.md';
const FILES = [GUIDE, NESTED, 'node_modules/core/README.md', 'a.md', 'tmp.md'];

let root: string;

beforeAll(async () => {
  root = normalizeSlashes(await mkdtemp(join(tmpdir(), 'jw-gi-override-')));
  await mkdir(join(root, '.git'));
  await writeFile(join(root, '.gitignore'), 'node_modules\ntmp.md\n');
  for (const file of FILES) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), file);
  }
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

/** The guides path, with an override. */
const guides = (respectGitignore?: boolean) => ({
  path: `${root}/node_modules/core/guides/**/*.md`,
  respectGitignore,
});

/** Reindex dependencies for a watch config, as the app wires them. */
function depsFor(watch: Partial<WatchConfig>): ExecuteReindexDeps {
  const config = makeWatchConfig({
    respectGitignore: undefined,
    ignored: [],
    ...watch,
  });
  return {
    config,
    gitignoreFilter: gitignoreFilterFor(config.watch),
  } as ExecuteReindexDeps;
}

/** The files a scope lists, relative to the root, sorted. */
async function listed(
  watch: Partial<WatchConfig>,
  scope: 'full' | 'rules' | 'path' = 'full',
  paths?: string[],
): Promise<string[]> {
  const files = await listScopeFiles(depsFor(watch), scope, paths);
  return files.map((f) => normalizeSlashes(f).slice(root.length + 1)).sort();
}

describe('gitignoreFilterFor', () => {
  it('opts out only the files the marked path matches', async () => {
    // The whole-repository path matches the README and tmp.md too: both stay
    // gitignored, whichever order the paths are in.
    const all = `${root}/**/*.md`;
    const expected = ['a.md', GUIDE, NESTED];
    expect(await listed({ paths: [all, guides(false)] })).toEqual(expected);
    expect(await listed({ paths: [guides(false), all] })).toEqual(expected);
  });

  it('keeps gitignore on for an unmarked path', async () => {
    const paths = [`${root}/**/*.md`, guides()];
    expect(await listed({ paths })).toEqual(['a.md']);
  });

  it('lets watch.ignored win over the opt-out', async () => {
    const watch = { paths: [guides(false)] };
    expect(
      await listed({ ...watch, ignored: ['**/guides/node_modules/**'] }),
    ).toEqual([GUIDE]);
    expect(await listed({ ...watch, ignored: ['**/node_modules/**'] })).toEqual(
      [],
    );
  });

  it('applies in the rules and path scopes', async () => {
    const watch = { paths: [`${root}/**/*.md`, guides(false)] };
    expect(await listed(watch, 'rules', [`${root}/**/config.md`])).toEqual([
      GUIDE,
    ]);
    expect(await listed(watch, 'path', [`${root}/${GUIDE}`])).toEqual([GUIDE]);
    await expect(
      listed(watch, 'path', [`${root}/node_modules/core/README.md`]),
    ).rejects.toBeInstanceOf(PathNotWatched);
  });

  it('expands a gitignored directory target to its marked files', async () => {
    const watch = { paths: [`${root}/**`, guides(false)] };
    const target = `${root}/node_modules/core`;
    expect(await listed(watch, 'path', [target])).toEqual([GUIDE, NESTED]);
    expect(await listed(watch, 'path', [`${target}/guides`])).toEqual([
      GUIDE,
      NESTED,
    ]);
  });

  it.each([
    ['node_modules/core', undefined],
    ['node_modules/missing.md', undefined],
    ['node_modules/core', false],
    ['node_modules/missing.md', false],
  ])(
    'refuses the gitignored target %s with no marked files (another path: %s)',
    async (target, respectGitignore) => {
      const other = { path: `${root}/other/**`, respectGitignore };
      await expect(
        listed({ paths: [`${root}/**`, other] }, 'path', [`${root}/${target}`]),
      ).rejects.toBeInstanceOf(PathNotWatched);
    },
  );

  it('refuses a directory an allowlist .gitignore ignores, when no path opts out', async () => {
    // As before the override existed: the directory reads as ignored
    // although its Markdown files do not.
    const repo = join(root, 'allowlist');
    await mkdir(join(repo, '.git'), { recursive: true });
    await mkdir(join(repo, 'docs'));
    await writeFile(join(repo, '.gitignore'), '*\n!*/\n!*.md\n');
    await writeFile(join(repo, 'docs', 'a.md'), 'a');
    const watch = { paths: [`${root}/allowlist/**`] };
    expect(await listed(watch)).toContain('allowlist/docs/a.md');
    await expect(
      listed(watch, 'path', [`${root}/allowlist/docs`]),
    ).rejects.toBeInstanceOf(PathNotWatched);
    await rm(repo, { recursive: true });
  });

  it("keeps the .gitignore files of a marked path's repository for other paths", () => {
    // The parent folder is no repository, so only the marked path leads to
    // this one's .gitignore; tmp.md must stay ignored.
    const filter = gitignoreFilterFor({
      paths: [`${dirname(root)}/**/*.md`, guides(false)],
    });
    expect(filter?.isIgnored(`${root}/tmp.md`)).toBe(true);
    expect(filter?.isIgnored(`${root}/${GUIDE}`)).toBe(false);
  });

  it('expands a marked bare directory as the watcher does', () => {
    const filter = gitignoreFilterFor({
      paths: [
        `${root}/**/*.md`,
        { path: `${root}/node_modules/core/guides`, respectGitignore: false },
      ],
    });
    expect(filter?.isIgnored(`${root}/${GUIDE}`)).toBe(false);
    expect(filter?.isIgnored(`${root}/tmp.md`)).toBe(true);
  });

  it('overrides an inherited false with true', async () => {
    const paths = [{ path: `${root}/*.md`, respectGitignore: true }, guides()];
    expect(await listed({ paths, respectGitignore: false })).toEqual([
      'a.md',
      GUIDE,
      NESTED,
    ]);
  });

  it('builds no filter when no path respects gitignore', () => {
    expect(gitignoreFilterFor({ paths: [guides(false)] })).toBeUndefined();
    expect(
      gitignoreFilterFor({ paths: [guides()], respectGitignore: false }),
    ).toBeUndefined();
  });
});
