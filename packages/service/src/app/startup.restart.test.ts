import { existsSync, writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { executeReindex } from '../api/executeReindex';
import type { InitialScanTracker } from '../api/InitialScanTracker';
import { createTestConfig } from '../test/helpers';
import { stub } from '../test/stub';
import { eventually } from '../test/waitFor';
import type { ChangeSourceHealthTracker } from '../watcher/ChangeSourceHealthTracker';
import type { JeevesWatcherFactories } from './factories';
import { JeevesWatcher } from './index';
import { RESTART_RECORD_FILE } from './processRestarter';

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

vi.mock('../api/executeReindex', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  executeReindex: vi.fn().mockResolvedValue(undefined),
}));

describe('JeevesWatcher startup: exit for a restart (D196)', () => {
  let stateDir: string;
  let app: JeevesWatcher | undefined;
  let createApiServer: ReturnType<typeof vi.fn>;
  let createFileSystemWatcher: ReturnType<typeof vi.fn>;
  const restarter = { restart: vi.fn() };
  let createProcessRestarter: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    stateDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-restart-app-'));
    createApiServer = vi.fn(() => ({
      listen: vi.fn().mockResolvedValue(''),
      close: vi.fn().mockResolvedValue(undefined),
    }));
    createFileSystemWatcher = vi.fn(() => ({
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
    }));
    createProcessRestarter = vi.fn(() => restarter);
    vi.mocked(executeReindex).mockClear();
    const base = createTestConfig();
    app = new JeevesWatcher(
      { ...base, stateDir, watch: { ...base.watch, changeSource: 'chokidar' } },
      join(stateDir, 'config.json'),
      stub({ name: 'watcher' }),
      {
        createVectorStoreClient: () =>
          stub({
            ensureCollection: vi.fn().mockResolvedValue(undefined),
            ensureTextIndex: vi.fn().mockResolvedValue(undefined),
          }),
        createDocumentProcessor: () =>
          stub({ sourceOperations: () => stub({ process: vi.fn() }) }),
        createFileSystemWatcher: stub(createFileSystemWatcher),
        createApiServer: stub(createApiServer),
        createProcessRestarter: stub<
          JeevesWatcherFactories['createProcessRestarter']
        >(createProcessRestarter),
      },
    );
  });

  afterEach(async () => {
    await app?.stop();
    app = undefined;
    await rm(stateDir, { recursive: true, force: true, maxRetries: 5 });
  });

  /** The health tracker the API server was given. */
  function health(): ChangeSourceHealthTracker {
    const [options] = createApiServer.mock.calls[0] as [
      { changeSourceHealth: ChangeSourceHealthTracker },
    ];
    return options.changeSourceHealth;
  }

  it(
    'after an exit for a restart, reports its cause and runs the deferred reindex once the initial scan is done and the queue has drained',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A restart forgets the reindex it owed.',
      },
    },
    async () => {
      const record = join(stateDir, RESTART_RECORD_FILE);
      writeFileSync(
        record,
        JSON.stringify({
          cause: 'watch-config-changed',
          at: '2026-11-05T16:00:00.000Z',
          reindex: 'rules',
        }),
      );
      await app!.start();
      expect(health().snapshot()).toMatchObject({
        lastRestartCause: 'watch-config-changed',
        lastRestartAt: '2026-11-05T16:00:00.000Z',
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(executeReindex).not.toHaveBeenCalled();
      // Kept until the deferred work has run.
      expect(existsSync(record)).toBe(true);
      const [, , , , wiring] = createFileSystemWatcher.mock.calls[0] as [
        unknown,
        unknown,
        unknown,
        unknown,
        { initialScanTracker: InitialScanTracker },
      ];
      wiring.initialScanTracker.start();
      wiring.initialScanTracker.complete();
      await eventually(() => {
        expect(executeReindex).toHaveBeenCalledExactlyOnceWith(
          expect.anything(),
          { scope: 'rules' },
        );
        expect(existsSync(record)).toBe(false);
      });
    },
  );
});
