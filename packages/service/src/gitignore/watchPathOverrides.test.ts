import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { listScopeFiles } from '../api/reindexFileScopes';
import type { ExecuteReindexDeps } from '../api/reindexTypes';
import type { WatchConfig } from '../config/types';
import { stub } from '../test/stub';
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
  return stub<ExecuteReindexDeps>({
    config,
    gitignoreFilter: gitignoreFilterFor(config.watch),
  });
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
  it(
    'opts out only the files the marked path matches',
    {
      meta: {
        harm: 'secrets',
        catches:
          'One folder that opts out of .gitignore brings ignored files of others, such as .env, into the search.',
      },
    },
    async () => {
      // The whole-repository path matches the README and tmp.md too: both stay
      // gitignored, whichever order the paths are in.
      const all = `${root}/**/*.md`;
      const expected = ['a.md', GUIDE, NESTED];
      expect(await listed({ paths: [all, guides(false)] })).toEqual(expected);
      expect(await listed({ paths: [guides(false), all] })).toEqual(expected);
    },
  );
});
