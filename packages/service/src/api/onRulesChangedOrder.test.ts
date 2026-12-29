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

import { stub } from '../test/stub';
import { eventually } from '../test/waitFor';
import { executeReindex } from './executeReindex';
import { createOnRulesChanged } from './onRulesChanged';

const config = stub<JeevesWatcherConfig>({
  inferenceRules: [],
  watch: { paths: [], ignored: [] },
});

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
    logger: stub(logger),
    processor: stub(processor),
    virtualRuleStore: store,
  });
  return { processor, logger, onRulesChanged };
}

describe('onRulesChanged ordering (#228)', () => {
  beforeEach(() => {
    vi.mocked(executeReindex).mockClear();
  });

  it(
    'reindexes only after the processor holds the new rules',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A reindex after a rule change still applies the old rules.',
      },
    },
    async () => {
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
    },
  );
});
