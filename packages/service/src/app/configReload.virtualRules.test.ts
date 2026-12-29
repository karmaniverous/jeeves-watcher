import { describe, expect, it, vi } from 'vitest';

import type { CompiledRule } from '../rules/compile';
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

describe('reloadConfig keeps virtual rules (#229)', () => {
  it(
    'passes config and virtual rules to the processor and the template engine',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A config reload drops the rules that other programs registered.',
      },
    },
    async () => {
      const { VirtualRuleStore } = await import('../rules/virtualRules');
      const { buildTemplateEngineAndCustomMapLib } =
        await import('./initialization');
      const store = new VirtualRuleStore();
      const virtualRule = {
        name: 'virtual',
        description: 'virtual',
        match: { type: 'object' },
        schema: [{ type: 'object' as const, properties: {} }],
      };
      store.register('plugin', [virtualRule]);
      const config = makeConfig();
      const { logger, factories } = makeDeps(config);
      const configCompiled = stub<CompiledRule>({
        rule: stub({ name: 'configured' }),
      });
      vi.mocked(factories.compileRules).mockReturnValue([configCompiled]);
      const updateRules = vi.fn();

      await reloadConfig(
        { config, watcher: undefined, gitignoreFilter: undefined },
        {
          configPath: '/path/to/config.json',
          factories,
          queue: stub({}),
          processor: stub({ updateRules }),
          logger,
          runtimeOptions: {},
          wiring: { initialScanTracker: stub({}) },
          virtualRuleStore: store,
        },
      );

      expect(updateRules.mock.calls[0]?.[0]).toEqual([
        configCompiled,
        ...store.getCompiled(),
      ]);
      const built = vi
        .mocked(buildTemplateEngineAndCustomMapLib)
        .mock.calls.at(-1)?.[0];
      expect(built?.inferenceRules).toContainEqual(virtualRule);
    },
  );
});

describe('reloadConfig with a virtual rule that breaks the build', () => {
  it(
    'warns and applies the config rules alone',
    {
      meta: {
        harm: 'outage',
        catches:
          'One bad registered rule keeps every later config change from taking effect.',
      },
    },
    async () => {
      const { VirtualRuleStore } = await import('../rules/virtualRules');
      const { buildTemplateEngineAndCustomMapLib } =
        await import('./initialization');
      vi.mocked(buildTemplateEngineAndCustomMapLib).mockRejectedValueOnce(
        new Error('missing template'),
      );
      const store = new VirtualRuleStore();
      store.register(
        'plugin',
        stub([
          {
            name: 'virtual',
            description: 'virtual',
            match: { type: 'object' },
            schema: [{ type: 'object', properties: {} }],
          },
        ]),
      );
      const config = makeConfig();
      const { logger, factories } = makeDeps(config);
      const warn = vi.spyOn(logger, 'warn');
      const configCompiled = stub<CompiledRule>({
        rule: stub({ name: 'configured' }),
      });
      vi.mocked(factories.compileRules).mockReturnValue([configCompiled]);
      const updateRules = vi.fn();

      await reloadConfig(
        { config, watcher: undefined, gitignoreFilter: undefined },
        {
          configPath: '/path/to/config.json',
          factories,
          queue: stub({}),
          processor: stub({ updateRules }),
          logger,
          runtimeOptions: {},
          wiring: { initialScanTracker: stub({}) },
          virtualRuleStore: store,
        },
      );

      expect(updateRules.mock.calls[0]?.[0]).toEqual([configCompiled]);
      expect(warn).toHaveBeenCalledOnce();
      expect(String(warn.mock.calls[0]?.[1])).toContain(
        'applying the config rules alone',
      );
    },
  );
});
