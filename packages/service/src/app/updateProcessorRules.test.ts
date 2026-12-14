/**
 * @module app/updateProcessorRules.test
 * The processor gets config and virtual rules together, with an engine built over both (#229).
 */

import { describe, expect, it, vi } from 'vitest';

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
});
