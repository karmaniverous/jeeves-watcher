import { describe, expect, it, vi } from 'vitest';

import { makeConfig, makeDeps } from '../test/reloadHarness';
import { stub } from '../test/stub';
import { reloadConfig } from './configReload';

// Partial mock: only replace buildTemplateEngineAndCustomMapLib
vi.mock('./initialization', async () => {
  const actual: Record<string, unknown> =
    await vi.importActual('./initialization');
  return {
    ...actual,
    buildTemplateEngineAndCustomMapLib: vi.fn().mockResolvedValue({
      templateEngine: undefined,
      customMapLib: undefined,
    }),
  };
});

// Mock executeReindex to avoid real reindexing
vi.mock('../api/executeReindex', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  executeReindex: vi.fn().mockResolvedValue(undefined),
}));

describe('reloadConfig', () => {
  it(
    'rebuilds watcher when watch paths change',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A folder added to the config is not watched.',
      },
    },
    async () => {
      const oldConfig = makeConfig({ paths: ['**/*.md'] });
      const newConfig = makeConfig({ paths: ['**/*.ts'] });

      const oldStop = vi.fn().mockResolvedValue(undefined);
      const newStart = vi.fn();
      const newWatcher = { start: newStart, stop: vi.fn() };

      const { logger, processor, factories } = makeDeps(newConfig, {
        createFileSystemWatcher: vi.fn().mockReturnValue(newWatcher),
      });

      const state = stub<Parameters<typeof reloadConfig>[0]>({
        config: oldConfig,
        watcher: stub({ start: vi.fn(), stop: oldStop }),
        gitignoreFilter: undefined,
      });

      await reloadConfig(state, {
        configPath: '/path/to/config.json',
        factories,
        queue: stub({}),
        processor,
        logger,
        runtimeOptions: {},
        wiring: { initialScanTracker: stub({}) },
      });

      expect(oldStop).toHaveBeenCalledOnce();
      expect(newStart).toHaveBeenCalledOnce();
      expect(state.watcher).toBe(newWatcher);
      expect(state.config).toBe(newConfig);
    },
  );
});
