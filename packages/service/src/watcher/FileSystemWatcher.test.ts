import { unlink, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { ContentHashCache } from '../cache';
import { GitignoreFilter } from '../gitignore';
import type { DocumentProcessorInterface } from '../processor';
import { stub } from '../test/stub';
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
  it.each([true, false])(
    'maps live add, change and unlink to create, modify and delete (move detection: %s)',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A new or changed file is not indexed, or a deleted one stays in the search.',
      },
    },
    async (enabled) => {
      const processed: string[] = [];
      harness = await startWatcherHarness({
        watch: () => ({ moveDetection: { enabled, bufferMs: 50 } }),
        options: () => ({ contentHashCache: new ContentHashCache() }),
        processor: stub<DocumentProcessorInterface>({
          processFile: (p) => {
            processed.push(`index:${basename(p)}`);
            return Promise.resolve();
          },
          deleteFile: (p) => {
            processed.push(`delete:${basename(p)}`);
            return Promise.resolve();
          },
        }),
      });
      const path = await harness.write('n.md', 'one');
      await waitFor(() => harness!.seen().includes('create:n.md'));
      await writeFile(path, 'two, longer');
      await waitFor(() => harness!.seen().includes('modify:n.md'));
      await unlink(path);
      await waitFor(() => harness!.seen().includes('delete:n.md'));
      expect(harness.vcs).toEqual(['add:n.md', 'change:n.md', 'unlink:n.md']);
      for (const job of harness.jobs) await job();
      expect(processed).toEqual(['index:n.md', 'index:n.md', 'delete:n.md']);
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
      await harness.write('skip.md', 'changed');
      await harness.write('junk/j.md');
      await harness.write('other.txt');
      await harness.write('late.md');
      await waitFor(() => harness!.seen().includes('create:late.md'));
      expect(harness.seen()).toEqual(['create:keep.md', 'create:late.md']);
    },
  );
});
