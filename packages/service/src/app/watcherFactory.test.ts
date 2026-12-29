import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { makeWatchConfig } from '../test/watchConfig';
import type { FileSystemWatcher } from '../watcher';
import type { JeevesWatcherFactories } from './factories';
import { rebuildWatcher } from './watcherFactory';

/** A watcher whose lifecycle calls are spies (returned beside it). */
function fakeWatcher(restartsToRebuild = false) {
  const start = vi.fn(() => Promise.resolve());
  const stop = vi.fn(() => Promise.resolve());
  const watcher = stub<FileSystemWatcher>({
    start,
    stop,
    restartsToRebuild,
  });
  return { watcher, start, stop };
}

const failingImport = () =>
  Promise.reject(
    Object.assign(new Error('gone'), { code: 'MODULE_NOT_FOUND' }),
  );

describe('rebuildWatcher', () => {
  const logger = pino({ level: 'silent' });

  it(
    'refuses a rebuild to parcel that cannot load; the old watcher never stops (D125)',
    {
      meta: {
        harm: 'outage',
        catches:
          'A switch to a file watcher that cannot load leaves the service watching nothing.',
      },
    },
    async () => {
      const old = fakeWatcher();
      const createFileSystemWatcher = vi.fn();
      const state = await rebuildWatcher(
        makeWatchConfig({ changeSource: 'parcel' }),
        stub<JeevesWatcherFactories>({ createFileSystemWatcher }),
        stub({}),
        stub({}),
        logger,
        {},
        { watcher: old.watcher },
        { importParcel: failingImport },
      );
      expect(state.watcher).toBe(old.watcher);
      expect(old.stop).not.toHaveBeenCalled();
      expect(createFileSystemWatcher).not.toHaveBeenCalled();
    },
  );

  it(
    'restarts the process instead of stopping a source that cannot stop in it (D196)',
    {
      meta: {
        harm: 'outage',
        catches:
          'On Windows a changed watch config stops a file watcher that hangs or crashes the process when stopped.',
      },
    },
    async () => {
      const old = fakeWatcher(true);
      const restart = vi.fn();
      const state = await rebuildWatcher(
        makeWatchConfig({ changeSource: 'chokidar' }),
        stub<JeevesWatcherFactories>({}),
        stub({}),
        stub({}),
        logger,
        {},
        { watcher: old.watcher },
        { restarter: { restart } },
        'rules',
      );
      expect(restart).toHaveBeenCalledExactlyOnceWith({
        cause: 'watch-config-changed',
        reindex: 'rules',
      });
      expect(state.restarting).toBe(true);
      expect(old.stop).not.toHaveBeenCalled();
    },
  );
});
