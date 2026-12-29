/**
 * @module app/startup.running.test
 * What the running app does with a changed config file, a notified source document and files deleted while it was down, over stubbed watchers and stores.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { ApiServerOptions } from '../api';
import type { JeevesWatcherConfig } from '../config/types';
import { stubApiServer, stubFactories } from '../test/appFactories';
import { createTestConfig } from '../test/helpers';
import { stub } from '../test/stub';
import { eventually } from '../test/waitFor';
import { normalizeSlashes } from '../util/normalizeSlashes';
import type { FileSystemWatcher } from '../watcher';
import type { ConfigWatcher } from './configWatcher';
import type { JeevesWatcherFactories } from './factories';
import { JeevesWatcher } from './index';

type ConfigWatcherOptions = ConstructorParameters<typeof ConfigWatcher>[0];

const { configWatch } = vi.hoisted(() => ({
  configWatch: { options: [] as unknown[] },
}));

vi.mock('./configWatcher', () => ({
  ConfigWatcher: class {
    constructor(options: unknown) {
      configWatch.options.push(options);
    }
    start(): void {
      // The test reports the changes.
    }
    stop(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

// One config for all: each call names another collection.
const base = createTestConfig();
let stateDir: string;
let app: JeevesWatcher | undefined;

beforeEach(async () => {
  configWatch.options.length = 0;
  stateDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-running-'));
});

afterEach(async () => {
  await app?.stop();
  app = undefined;
  await rm(stateDir, { recursive: true, force: true, maxRetries: 5 });
});

/** The test config, watching the folders `paths`. */
function watching(...paths: string[]): JeevesWatcherConfig {
  return {
    ...base,
    stateDir,
    watch: {
      ...base.watch,
      changeSource: 'chokidar',
      indexCheckOnStart: false,
      paths: paths.map((path) => join(stateDir, path, '**/*')),
    },
  };
}

/** Start the app on `config` with stubs, and these factories. */
async function startApp(
  config: JeevesWatcherConfig,
  factories: Partial<JeevesWatcherFactories> = {},
): Promise<void> {
  app = new JeevesWatcher(
    config,
    join(stateDir, 'config.json'),
    stub({ name: 'watcher' }),
    stubFactories(factories),
  );
  await app.start();
}

it(
  'watches the folders of the newest config only, after each change of the file',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'A changed config file is not applied, or the folders of an earlier one stay watched beside the new ones.',
    },
  },
  async () => {
    const watched = new Set<string>();
    const loadConfig = vi
      .fn<JeevesWatcherFactories['loadConfig']>()
      .mockResolvedValueOnce(watching('b'))
      .mockResolvedValueOnce(watching('c'));
    await startApp(watching('a'), {
      loadConfig,
      createFileSystemWatcher: (watch) => {
        const key = JSON.stringify(watch.paths);
        return stub<FileSystemWatcher>({
          restartsToRebuild: false,
          start: () => {
            watched.add(key);
            return Promise.resolve();
          },
          stop: () => {
            watched.delete(key);
            return Promise.resolve();
          },
        });
      },
    });
    const { onChange } = configWatch.options[0] as ConfigWatcherOptions;

    await onChange();
    await onChange();

    expect([...watched]).toEqual([JSON.stringify(watching('c').watch.paths)]);
  },
);

it(
  'processes a source document it is notified of',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'Notifications of source documents are accepted, but none is ever processed.',
    },
  },
  async () => {
    const process = vi.fn().mockResolvedValue({ status: 'indexed' });
    let options: ApiServerOptions | undefined;
    await startApp(watching('a'), {
      createDocumentProcessor: () =>
        stub({ sourceOperations: () => stub({ process }) }),
      createApiServer: (given) => {
        options = given;
        return stubApiServer();
      },
    });

    options?.sourceQueue?.enqueue('notes://1', 'note');

    await eventually(() => {
      expect(process).toHaveBeenCalledOnce();
    });
  },
);

it(
  'removes a file that was deleted while the service was down from the index',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'The app never starts the index check, so a file deleted while the service was down stays in the search.',
    },
  },
  async () => {
    const gone = `${normalizeSlashes(stateDir)}/a/gone.md`;
    const deleteFile = vi.fn().mockResolvedValue(undefined);
    const config = watching('a');
    await startApp(
      { ...config, watch: { ...config.watch, indexCheckOnStart: true } },
      {
        createVectorStoreClient: () =>
          stub({
            ensureCollection: () => Promise.resolve(),
            ensureTextIndex: () => Promise.resolve(),
            scrollPage: () =>
              Promise.resolve({
                points: [{ id: '1', payload: { file_path: gone } }],
              }),
          }),
        createDocumentProcessor: () =>
          stub({ deleteFile, sourceOperations: () => stub({}) }),
        createFileSystemWatcher: (_watch, _queue, _processor, _log, options) =>
          stub<FileSystemWatcher>({
            start: async () => {
              await options?.onInitialScanComplete?.({
                roots: [normalizeSlashes(stateDir)],
                skipReason: () => undefined,
                has: () => false,
                live: () => true,
              });
            },
            stop: () => Promise.resolve(),
          }),
      },
    );

    await eventually(() => {
      expect(deleteFile).toHaveBeenCalledExactlyOnceWith(gone);
    });
  },
);
