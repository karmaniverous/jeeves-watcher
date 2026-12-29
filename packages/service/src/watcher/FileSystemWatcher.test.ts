import { unlink, writeFile } from 'node:fs/promises';

import { afterEach, describe, expect, it } from 'vitest';

import { GitignoreFilter } from '../gitignore';
import { waitFor } from '../test/waitFor';
import {
  startWatcherHarness,
  type WatcherHarness,
} from '../test/watcherHarness';
import { normalizeSlashes } from '../util/normalizeSlashes';

let harness: WatcherHarness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

describe('FileSystemWatcher (chokidar source, real filesystem)', () => {
  it(
    'maps live add, change and unlink to create, modify and delete',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'With polling a new, changed or deleted file never reaches the index.',
      },
    },
    async () => {
      harness = await startWatcherHarness();
      const path = await harness.write('n.md', 'one');
      await waitFor(() => harness!.seen().includes('create:n.md'));
      await writeFile(path, 'two, longer');
      await waitFor(() => harness!.seen().includes('modify:n.md'));
      await unlink(path);
      await waitFor(() => harness!.seen().includes('delete:n.md'));
      expect(harness.vcs).toEqual(['add:n.md', 'change:n.md', 'unlink:n.md']);
    },
  );

  it(
    'drops glob-rejected, ignored and gitignored files',
    {
      meta: {
        harm: 'secrets',
        catches:
          'Files listed in .gitignore, such as .env, can be found in the search.',
      },
    },
    async () => {
      harness = await startWatcherHarness({
        files: { '.gitignore': 'skip.md\n', 'skip.md': 's', 'keep.md': 'k' },
        watch: (root) => ({
          paths: [`${normalizeSlashes(root)}/**/*.md`],
          ignored: ['**/junk/**'],
        }),
        options: (root) => ({ gitignoreFilter: new GitignoreFilter([root]) }),
      });
      expect(harness.seen()).toEqual(['create:keep.md']);
      await harness.write('junk/j.md');
      await harness.write('other.txt');
      await harness.write('late.md');
      await waitFor(() => harness!.seen().includes('create:late.md'));
      expect(harness.seen()).toEqual(['create:keep.md', 'create:late.md']);
    },
  );
});
