/**
 * @module app/updateProcessorRules.test
 * The processor gets config and virtual rules together, with an engine built over both (#229).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { InferenceRule, JeevesWatcherConfig } from '../config/types';
import { VirtualRuleStore } from '../rules/virtualRules';

vi.mock('./initialization', () => ({
  buildTemplateEngineAndCustomMapLib: vi.fn().mockResolvedValue({
    templateEngine: 'engine',
    customMapLib: 'lib',
  }),
}));

import { buildTemplateEngineAndCustomMapLib } from './initialization';
import { updateProcessorRules } from './updateProcessorRules';

const rule = (name: string): InferenceRule => ({
  name,
  description: name,
  match: { type: 'object' },
  schema: [{ type: 'object', properties: {} }],
});

const config = (inferenceRules?: InferenceRule[]) =>
  ({ inferenceRules, watch: { paths: [] } }) as unknown as JeevesWatcherConfig;

describe('updateProcessorRules', () => {
  afterEach(() => {
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockResolvedValue({
      templateEngine: 'engine',
      customMapLib: 'lib',
    } as never);
  });

  it('compiles config rules, then virtual rules, and builds the engine over both', async () => {
    const store = new VirtualRuleStore();
    store.register('plugin', [rule('virtual')]);
    const updateRules = vi.fn();

    const count = await updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor: { updateRules },
      virtualRuleStore: store,
    });

    expect(count).toBe(2);
    const [compiled, engine, lib] = updateRules.mock.calls[0] as [
      Array<{ rule: InferenceRule }>,
      unknown,
      unknown,
    ];
    expect(compiled.map((c) => c.rule.name)).toEqual(['configured', 'virtual']);
    expect([engine, lib]).toEqual(['engine', 'lib']);
    expect(
      vi.mocked(buildTemplateEngineAndCustomMapLib).mock.calls.at(-1),
    ).toEqual([
      expect.objectContaining({
        inferenceRules: [rule('configured'), rule('virtual')],
      }),
      '/cfg',
    ]);
  });

  it('works with no virtual rule store and no config rules', async () => {
    const updateRules = vi.fn();
    const count = await updateProcessorRules({
      config: config(),
      configDir: '/cfg',
      processor: { updateRules },
    });
    expect(count).toBe(0);
    expect(updateRules).toHaveBeenCalledWith([], 'engine', 'lib');
  });

  it('leaves the processor as it was when the engine cannot be built', async () => {
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockRejectedValueOnce(
      new Error('bad helper'),
    );
    const updateRules = vi.fn();
    await expect(
      updateProcessorRules({
        config: config([rule('configured')]),
        configDir: '/cfg',
        processor: { updateRules },
      }),
    ).rejects.toThrow('bad helper');
    expect(updateRules).not.toHaveBeenCalled();
  });

  it('applies only the latest of two overlapping calls', async () => {
    const resolvers: Array<(v: unknown) => void> = [];
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(resolve as (v: unknown) => void);
        }),
    );
    const updateRules = vi.fn();
    const processor = { updateRules };
    const store = new VirtualRuleStore();
    const first = updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor,
    });
    store.register('plugin', [rule('virtual')]);
    const second = updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor,
      virtualRuleStore: store,
    });
    resolvers[1]?.({ templateEngine: 'new', customMapLib: 'lib' });
    await expect(second).resolves.toBe(2);
    resolvers[0]?.({ templateEngine: 'old', customMapLib: 'lib' });
    await expect(first).resolves.toBeUndefined();
    expect(updateRules).toHaveBeenCalledOnce();
    expect(updateRules.mock.calls[0]?.[1]).toBe('new');
  });

  it('falls back to the config rules when the virtual rules break the build', async () => {
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockRejectedValueOnce(
      new Error('missing template'),
    );
    const store = new VirtualRuleStore();
    store.register('plugin', [rule('virtual')]);
    const updateRules = vi.fn();
    const onVirtualRulesFailed = vi.fn();

    const count = await updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor: { updateRules },
      virtualRuleStore: store,
      onVirtualRulesFailed,
    });

    expect(count).toBe(1);
    expect(onVirtualRulesFailed).toHaveBeenCalledWith(
      new Error('missing template'),
    );
    const compiled = updateRules.mock.calls[0]?.[0] as Array<{
      rule: InferenceRule;
    }>;
    expect(compiled.map((c) => c.rule.name)).toEqual(['configured']);
    expect(
      vi.mocked(buildTemplateEngineAndCustomMapLib).mock.calls.at(-1)?.[0],
    ).toMatchObject({ inferenceRules: [rule('configured')] });
  });

  it('rethrows without a fallback when there are no virtual rules', async () => {
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockRejectedValueOnce(
      new Error('bad helper'),
    );
    const onVirtualRulesFailed = vi.fn();
    await expect(
      updateProcessorRules({
        config: config([rule('configured')]),
        configDir: '/cfg',
        processor: { updateRules: vi.fn() },
        virtualRuleStore: new VirtualRuleStore(),
        onVirtualRulesFailed,
      }),
    ).rejects.toThrow('bad helper');
    expect(onVirtualRulesFailed).not.toHaveBeenCalled();
  });

  it('lets an older call apply when the newer one fails', async () => {
    const settle: Array<{
      resolve: (v: unknown) => void;
      reject: (e: Error) => void;
    }> = [];
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          settle.push({ resolve: resolve as (v: unknown) => void, reject });
        }),
    );
    const updateRules = vi.fn();
    const processor = { updateRules };
    const older = updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor,
    });
    const newer = updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor,
    });
    settle[1]?.reject(new Error('missing template'));
    await expect(newer).rejects.toThrow('missing template');
    settle[0]?.resolve({ templateEngine: 'old', customMapLib: 'lib' });
    await expect(older).resolves.toBe(1);
    expect(updateRules).toHaveBeenCalledOnce();
  });

  it('skips the fallback and its warning once a newer call has applied', async () => {
    const settle: Array<{
      resolve: (v: unknown) => void;
      reject: (e: Error) => void;
    }> = [];
    vi.mocked(buildTemplateEngineAndCustomMapLib).mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          settle.push({ resolve: resolve as (v: unknown) => void, reject });
        }),
    );
    const store = new VirtualRuleStore();
    store.register('plugin', [rule('virtual')]);
    const processor = { updateRules: vi.fn() };
    const onVirtualRulesFailed = vi.fn();
    const older = updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor,
      virtualRuleStore: store,
      onVirtualRulesFailed,
    });
    const newer = updateProcessorRules({
      config: config([rule('configured')]),
      configDir: '/cfg',
      processor,
    });
    settle[1]?.resolve({ templateEngine: 'new', customMapLib: 'lib' });
    await newer;
    settle[0]?.reject(new Error('missing template'));
    await expect(older).resolves.toBeUndefined();
    expect(onVirtualRulesFailed).not.toHaveBeenCalled();
    expect(settle).toHaveLength(2);
  });

  it('applies every call that runs after the last one ended', async () => {
    const updateRules = vi.fn();
    const processor = { updateRules };
    for (const name of ['first', 'second']) {
      await expect(
        updateProcessorRules({
          config: config([rule(name)]),
          configDir: '/cfg',
          processor,
        }),
      ).resolves.toBe(1);
    }
    expect(updateRules).toHaveBeenCalledTimes(2);
  });
});
