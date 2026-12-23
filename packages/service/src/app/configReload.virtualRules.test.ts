/**
 * @module app/configReload.virtualRules.test
 * A config reload keeps the registered virtual rules (#229), and falls back to the config rules alone when a virtual rule breaks the build.
 */

import { describe, expect, it, vi } from 'vitest';

import { makeConfig, makeDeps } from '../test/reloadHarness';
import { eventually } from '../test/waitFor';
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
  it('passes config and virtual rules to the processor and the template engine', async () => {
    const { VirtualRuleStore } = await import('../rules/virtualRules');
    const { buildTemplateEngineAndCustomMapLib } =
      await import('./initialization');
    const store = new VirtualRuleStore();
    const virtualRule = {
      name: 'virtual',
      description: 'virtual',
      match: { type: 'object' },
      schema: [{ type: 'object', properties: {} }],
    };
    store.register('plugin', [virtualRule] as never);
    const config = makeConfig();
    const { logger, factories } = makeDeps(config);
    const configCompiled = { rule: { name: 'configured' } };
    vi.mocked(factories.compileRules).mockReturnValue([
      configCompiled,
    ] as never);
    const updateRules = vi.fn();
    const processor = { updateRules } as never;

    await reloadConfig(
      { config, watcher: undefined, gitignoreFilter: undefined },
      {
        configPath: '/path/to/config.json',
        factories,
        queue: {} as never,
        processor,
        logger,
        runtimeOptions: {},
        wiring: { initialScanTracker: {} as never },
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
  });
});

describe('reloadConfig with a virtual rule that breaks the build', () => {
  it('warns and applies the config rules alone', async () => {
    const { VirtualRuleStore } = await import('../rules/virtualRules');
    const { buildTemplateEngineAndCustomMapLib } =
      await import('./initialization');
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockRejectedValueOnce(
      new Error('missing template'),
    );
    const store = new VirtualRuleStore();
    store.register('plugin', [
      {
        name: 'virtual',
        description: 'virtual',
        match: { type: 'object' },
        schema: [{ type: 'object', properties: {} }],
      },
    ] as never);
    const config = makeConfig();
    const { logger, factories } = makeDeps(config);
    const warn = vi.spyOn(logger, 'warn');
    const configCompiled = { rule: { name: 'configured' } };
    vi.mocked(factories.compileRules).mockReturnValue([
      configCompiled,
    ] as never);
    const updateRules = vi.fn();

    await reloadConfig(
      { config, watcher: undefined, gitignoreFilter: undefined },
      {
        configPath: '/path/to/config.json',
        factories,
        queue: {} as never,
        processor: { updateRules } as never,
        logger,
        runtimeOptions: {},
        wiring: { initialScanTracker: {} as never },
        virtualRuleStore: store,
      },
    );

    expect(updateRules.mock.calls[0]?.[0]).toEqual([configCompiled]);
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0]?.[1])).toContain(
      'applying the config rules alone',
    );
  });
});

describe('reloadConfig overtaken by a newer rules update', () => {
  it('keeps the newer rules and says so', async () => {
    const { buildTemplateEngineAndCustomMapLib } =
      await import('./initialization');
    const { updateProcessorRules } = await import('./updateProcessorRules');
    let finishReloadBuild: (v: unknown) => void = () => undefined;
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishReloadBuild = resolve as (v: unknown) => void;
        }),
    );
    const config = makeConfig();
    const { logger, factories } = makeDeps(config);
    const info = vi.spyOn(logger, 'info');
    const updateRules = vi.fn();
    const processor = { updateRules } as never;

    const reload = reloadConfig(
      { config, watcher: undefined, gitignoreFilter: undefined },
      {
        configPath: '/path/to/config.json',
        factories,
        queue: {} as never,
        processor,
        logger,
        runtimeOptions: {},
        wiring: { initialScanTracker: {} as never },
      },
    );
    await eventually(() => {
      expect(buildTemplateEngineAndCustomMapLib).toHaveBeenCalled();
    });
    await updateProcessorRules({ config, configDir: '/cfg', processor });
    finishReloadBuild({ templateEngine: undefined, customMapLib: undefined });
    await reload;

    expect(updateRules).toHaveBeenCalledOnce();
    expect(info.mock.calls.map((c) => String(c[1]))).toContain(
      'Config reloaded; a newer rules update had already set the processor rules',
    );
  });
});
