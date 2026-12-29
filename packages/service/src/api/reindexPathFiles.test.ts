import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import type { GitignoreFilter } from '../gitignore';
import { stub } from '../test/stub';
import { normalizeSlashes } from '../util/normalizeSlashes';
import { PathNotWatched } from './errors';
import { collectPathFiles } from './reindexPathFiles';

let root: string;
let config: JeevesWatcherConfig;

beforeAll(async () => {
  root = normalizeSlashes(await mkdtemp(join(tmpdir(), 'jw-path-files-')));
  await mkdir(`${root}/docs`);
  await writeFile(`${root}/docs/a.md`, 'a');
  await writeFile(`${root}/docs/b.md`, 'b');
  await writeFile(`${root}/other.md`, 'x');
  config = stub<JeevesWatcherConfig>({
    watch: { paths: [`${root}/docs/**`], ignored: [] },
  });
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('collectPathFiles', () => {
  /** The rejection of a promise (undefined when it resolves). */
  const failure = (promise: Promise<unknown>) =>
    promise.then(
      () => undefined,
      (e: unknown) => e,
    );

  it(
    'rejects an unwatched path with 403 path_not_watched',
    {
      meta: {
        harm: 'access',
        catches:
          'A reindex request puts a file outside the watched folders into the search.',
      },
    },
    async () => {
      const error = await failure(
        collectPathFiles([`${root}/other.md`], config, undefined),
      );
      expect(error).toBeInstanceOf(PathNotWatched);
      expect(error).toMatchObject({
        statusCode: 403,
        code: 'WATCHER_PATH_NOT_WATCHED',
        message: 'The path is outside the watched scope or is gitignored.',
      });
    },
  );

  it(
    'leaves out a gitignored file, named or in a named folder',
    {
      meta: {
        harm: 'access',
        catches:
          'A reindex request puts a gitignored file, such as one with passwords, into the search.',
      },
    },
    async () => {
      const gitignoreFilter = stub<GitignoreFilter>({
        hasExemptions: false,
        // A listed file comes with the separators of the OS.
        isIgnored: (path) => normalizeSlashes(path) === `${root}/docs/a.md`,
      });
      await expect(
        collectPathFiles([`${root}/docs/a.md`], config, gitignoreFilter),
      ).rejects.toBeInstanceOf(PathNotWatched);
      const files = await collectPathFiles(
        [`${root}/docs`],
        config,
        gitignoreFilter,
      );
      expect(files.map(normalizeSlashes)).toEqual([`${root}/docs/b.md`]);
    },
  );
});
