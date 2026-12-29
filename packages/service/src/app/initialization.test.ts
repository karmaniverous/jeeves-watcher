import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { makeWatchConfig } from '../test/watchConfig';
import type { FileSystemWatcher } from '../watcher';
import type { JeevesWatcherFactories } from './factories';
import { rebuildWatcher } from './watcherFactory';

vi.mock('../vcs', async (importOriginal) => ({
  ...(await importOriginal()),
  checkGitAvailable: vi.fn().mockResolvedValue(true),
  killsLauncher: vi.fn().mockReturnValue(false),
  configureRepoIdentity: vi.fn().mockResolvedValue(undefined),
  initRepo: vi.fn().mockResolvedValue(undefined),
  ensureGitignore: vi.fn().mockResolvedValue(undefined),
}));

describe('rebuildWatcher', () => {
  it(
    'falls back to old watcher when creation fails',
    {
      meta: {
        harm: 'outage',
        catches:
          'A config change that cannot be applied leaves the service watching nothing.',
      },
    },
    async () => {
      const oldStart = vi.fn();
      const oldStop = vi.fn().mockResolvedValue(undefined);
      const oldWatcher = stub<FileSystemWatcher>({
        start: oldStart,
        stop: oldStop,
      });
      const logger = pino({ level: 'silent' });

      const factories = stub<JeevesWatcherFactories>({
        createFileSystemWatcher: vi.fn().mockImplementation(() => {
          throw new Error('creation failed');
        }),
      });

      const result = await rebuildWatcher(
        makeWatchConfig(),
        factories,
        stub({}),
        stub({}),
        logger,
        {},
        { watcher: oldWatcher },
      );

      expect(result.watcher).toBe(oldWatcher);
      expect(oldStart).toHaveBeenCalledOnce();
    },
  );
});
