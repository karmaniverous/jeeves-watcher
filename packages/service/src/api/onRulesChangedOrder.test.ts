/**
 * @module api/onRulesChangedOrder.test
 * The reindex after a rule registration starts only once the processor holds the new rules (#228).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { InferenceRule, JeevesWatcherConfig } from '../config/types';
import { VirtualRuleStore } from '../rules/virtualRules';

const engine = vi.hoisted(() => ({
  resolve: undefined as undefined | ((value: unknown) => void),
  reject: undefined as undefined | ((error: Error) => void),
  resolvers: [] as ((value: unknown) => void)[],
  rejecters: [] as ((error: Error) => void)[],
}));

vi.mock('../app/initialization', () => ({
  buildTemplateEngineAndCustomMapLib: vi.fn(
    () =>
      new Promise((resolve, reject) => {
        engine.resolve = resolve;
        engine.reject = reject;
        engine.resolvers.push(resolve);
        engine.rejecters.push(reject);
      }),
  ),
}));

vi.mock('./executeReindex', () => ({
  executeReindex: vi.fn().mockResolvedValue({}),
  reindexDepsFrom: vi.fn(),
}));

import { updateProcessorRules } from '../app/updateProcessorRules';
import { eventually } from '../test/waitFor';
import { executeReindex } from './executeReindex';
import { createOnRulesChanged } from './onRulesChanged';

const config = {
  inferenceRules: [],
  watch: { paths: [], ignored: [] },
} as unknown as JeevesWatcherConfig;

const META_RULE: InferenceRule = {
  name: 'meta',
  description: 'meta',
  match: {
    type: 'object',
    properties: {
      file: {
        type: 'object',
        properties: { path: { type: 'string', glob: '**/.meta/**' } },
      },
    },
  },
  schema: [{ type: 'object', properties: {} }],
};

/** A callback over one registered rule with a match glob. */
function setup() {
  const processor = { updateRules: vi.fn() };
  const logger = { error: vi.fn(), info: vi.fn(), warn: vi.fn() };
  const store = new VirtualRuleStore();
  store.register('meta', [META_RULE]);
  const onRulesChanged = createOnRulesChanged({
    configPath: '/tmp/config.json',
    getConfig: () => config,
    logger: logger as never,
    processor: processor as never,
    virtualRuleStore: store,
  });
  return { processor, logger, onRulesChanged };
}

describe('onRulesChanged ordering (#228)', () => {
  beforeEach(() => {
    vi.mocked(executeReindex).mockClear();
  });

  it('does not reindex when the processor rules could not be updated', async () => {
    const { processor, logger, onRulesChanged } = setup();
    onRulesChanged();
    engine.reject?.(new Error('bad helper'));
    await eventually(() => {
      expect(logger.error).toHaveBeenCalledOnce();
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(processor.updateRules).not.toHaveBeenCalled();
    expect(executeReindex).not.toHaveBeenCalled();
  });

  it('reindexes only after the processor holds the new rules', async () => {
    const { processor, onRulesChanged } = setup();

    onRulesChanged();
    await new Promise((r) => setTimeout(r, 10));
    expect(executeReindex).not.toHaveBeenCalled();

    engine.resolve?.({ templateEngine: undefined, customMapLib: undefined });
    await eventually(() => {
      expect(executeReindex).toHaveBeenCalledOnce();
    });
    expect(processor.updateRules).toHaveBeenCalledOnce();
    expect(processor.updateRules.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(executeReindex).mock.invocationCallOrder[0],
    );
  });

  it('skips the reindex of a change a later one superseded', async () => {
    const { processor, onRulesChanged } = setup();
    engine.resolvers.length = 0;
    onRulesChanged();
    onRulesChanged();
    const built = { templateEngine: undefined, customMapLib: undefined };
    engine.resolvers[1]?.(built);
    engine.resolvers[0]?.(built);
    await eventually(() => {
      expect(executeReindex).toHaveBeenCalledOnce();
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(executeReindex).toHaveBeenCalledOnce();
    expect(processor.updateRules).toHaveBeenCalledOnce();
  });

  it('reindexes for an older change when the newer one fails', async () => {
    const { logger, onRulesChanged } = setup();
    engine.resolvers.length = 0;
    engine.rejecters.length = 0;
    onRulesChanged();
    onRulesChanged();
    engine.rejecters[1]?.(new Error('missing template'));
    await eventually(() => {
      expect(logger.error).toHaveBeenCalledOnce();
    });
    engine.resolvers[0]?.({
      templateEngine: undefined,
      customMapLib: undefined,
    });
    await eventually(() => {
      expect(executeReindex).toHaveBeenCalledOnce();
    });
  });

  it('still reindexes when a newer reload set the processor rules', async () => {
    const { processor, onRulesChanged } = setup();
    engine.resolvers.length = 0;
    onRulesChanged();
    const reload = updateProcessorRules({
      config,
      configDir: '/tmp',
      processor: processor,
    });
    const built = { templateEngine: undefined, customMapLib: undefined };
    engine.resolvers[1]?.(built);
    await reload;
    engine.resolvers[0]?.(built);
    await eventually(() => {
      expect(executeReindex).toHaveBeenCalledOnce();
    });
    expect(processor.updateRules).toHaveBeenCalledOnce();
  });
});
