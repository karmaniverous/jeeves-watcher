/**
 * @module watcher/FileSystemWatcher.gitignoreOverride.test
 * `FileSystemWatcher` with a watch path marked `respectGitignore: false`, over both real change sources: the initial scan, live events and a `.gitignore` change all keep the marked path's files and no other gitignored file; an unnamed `node_modules` folder warns.
 */

import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { WatchConfig } from '../config/types';
import { gitignoreFilterFor } from '../gitignore/watchPathOverrides';
import { waitFor } from '../test/waitFor';
import {
  eventsOf,
  startWatcherHarness,
  type WatcherHarness,
} from '../test/watcherHarness';
import { normalizeSlashes } from '../util/normalizeSlashes';

const GUIDES = 'node_modules/core/guides';

describe.each(['chokidar', 'parcel'] as const)(
  'a watch path with respectGitignore: false (%s)',
  (changeSource) => {
    let harness: WatcherHarness | undefined;

    afterEach(async () => {
      await harness?.close();
      harness = undefined;
    });

    /** Start on a repository whose `.gitignore` lists `node_modules`. */
    async function start(
      paths: (root: string) => WatchConfig['paths'],
      logger?: pino.Logger,
    ): Promise<WatcherHarness> {
      const watch = (root: string) => ({
        paths: paths(normalizeSlashes(root)),
        changeSource,
      });
      harness = await startWatcherHarness({
        files: {
          '.git/HEAD': 'ref: refs/heads/main',
          '.gitignore': 'node_modules\n',
          'a.md': 'a',
          [`${GUIDES}/config.md`]: 'guide',
          'node_modules/core/README.md': 'readme',
        },
        watch,
        options: (root) => ({
          gitignoreFilter: gitignoreFilterFor(watch(root)),
        }),
        logger,
      });
      return harness;
    }

    it('indexes and follows the marked files only', async () => {
      const h = await start((root) => [
        `${root}/**/*.md`,
        { path: `${root}/${GUIDES}/**/*.md`, respectGitignore: false },
      ]);
      expect(eventsOf(h, 'create').sort()).toEqual([
        'a.md',
        `${GUIDES}/config.md`,
      ]);

      await h.write('node_modules/core/CHANGELOG.md');
      await h.write(`${GUIDES}/slack.md`);
      await waitFor(() => eventsOf(h, 'create').includes(`${GUIDES}/slack.md`));
      await h.write(`${GUIDES}/config.md`, 'guide, changed');
      await waitFor(() =>
        eventsOf(h, 'modify').includes(`${GUIDES}/config.md`),
      );
      await rm(join(h.root, GUIDES, 'slack.md'));
      await waitFor(() => eventsOf(h, 'delete').includes(`${GUIDES}/slack.md`));
      expect(h.seen().filter((e) => /README|CHANGELOG/.test(e))).toEqual([]);
    });

    it('keeps the marked files when .gitignore changes', async () => {
      const h = await start((root) => [
        `${root}/**`,
        { path: `${root}/${GUIDES}/**`, respectGitignore: false },
      ]);
      await h.write('.gitignore', 'node_modules\na.md\n');
      await waitFor(
        () => !h.watcher.getWatchedFiles().some((f) => f.endsWith('a.md')),
      );
      expect(
        h.watcher
          .getWatchedFiles()
          .map((f) => normalizeSlashes(f).toLowerCase()),
      ).toContain(
        `${normalizeSlashes(h.root)}/${GUIDES}/config.md`.toLowerCase(),
      );
    });

    it('warns when the marked path takes in a node_modules it does not name', async () => {
      const logger = pino({ level: 'silent' });
      const warn = vi.spyOn(logger, 'warn');
      await start(
        (root) => [{ path: `${root}/**/*.md`, respectGitignore: false }],
        logger,
      );
      const warned = warn.mock.calls.filter(([, message]) =>
        String(message).includes('node_modules folder it does not name'),
      );
      expect(warned).toHaveLength(1);
    });
  },
);
