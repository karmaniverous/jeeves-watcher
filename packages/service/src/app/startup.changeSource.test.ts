import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTestConfig } from '../test/helpers';
import { stub } from '../test/stub';
import type { JeevesWatcherFactories } from './factories';
import { JeevesWatcher } from './index';

vi.mock('./configWatcher', () => ({
  ConfigWatcher: class {
    start(): void {
      // Nothing to watch.
    }
    stop(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

describe('JeevesWatcher startup: change source', () => {
  let stateDir: string;
  let app: JeevesWatcher | undefined;
  let listen: ReturnType<typeof vi.fn>;
  let createApiServer: ReturnType<typeof vi.fn>;
  let watcherStart: ReturnType<typeof vi.fn>;
  let createFileSystemWatcher: ReturnType<typeof vi.fn>;

  /** Factories with stubs; `importParcel` as given. */
  function factories(
    importParcel: JeevesWatcherFactories['importParcel'],
  ): Partial<JeevesWatcherFactories> {
    return {
      createVectorStoreClient: () =>
        stub({
          ensureCollection: vi.fn().mockResolvedValue(undefined),
          ensureTextIndex: vi.fn().mockResolvedValue(undefined),
        }),
      createDocumentProcessor: () =>
        stub({ sourceOperations: () => stub({ process: vi.fn() }) }),
      createFileSystemWatcher: stub(createFileSystemWatcher),
      createApiServer: stub(createApiServer),
      importParcel,
    };
  }

  /** An app over the test config with `changeSource`. */
  function makeApp(
    changeSource: 'parcel' | 'chokidar' | undefined,
    importParcel: JeevesWatcherFactories['importParcel'],
  ): JeevesWatcher {
    const base = createTestConfig();
    return new JeevesWatcher(
      { ...base, stateDir, watch: { ...base.watch, changeSource } },
      join(stateDir, 'config.json'),
      stub({ name: 'watcher' }),
      factories(importParcel),
    );
  }

  beforeEach(async () => {
    stateDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-source-'));
    listen = vi.fn().mockResolvedValue('');
    createApiServer = vi.fn(() => ({
      listen,
      close: vi.fn().mockResolvedValue(undefined),
    }));
    watcherStart = vi.fn().mockResolvedValue(undefined);
    createFileSystemWatcher = vi.fn(() => ({
      start: watcherStart,
      stop: vi.fn().mockResolvedValue(undefined),
    }));
  });

  afterEach(async () => {
    await app?.stop();
    app = undefined;
    await rm(stateDir, { recursive: true, force: true, maxRetries: 5 });
  });

  it(
    'refuses to start before listening when parcel cannot load (D125)',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Without its file watcher the service starts and never sees a change.',
      },
    },
    async () => {
      app = makeApp(undefined, () =>
        Promise.reject(
          Object.assign(new Error('no prebuild'), { code: 'MODULE_NOT_FOUND' }),
        ),
      );
      await expect(app.start()).rejects.toThrow(
        "watch.changeSource 'parcel': @parcel/watcher failed to load (MODULE_NOT_FOUND). Reinstall the service, or set watch.changeSource: chokidar.",
      );
      expect(createApiServer).not.toHaveBeenCalled();
      expect(createFileSystemWatcher).not.toHaveBeenCalled();
    },
  );
});
