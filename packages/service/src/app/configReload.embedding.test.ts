import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { executeReindex } from '../api/executeReindex';
import type { JeevesWatcherConfig } from '../config/types';
import type { WatcherProcessor } from '../processor';
import { makeConfig, makeDeps } from '../test/reloadHarness';
import { reloadConfig } from './configReload';
import { checkEmbeddingReload } from './embeddingReload';
import type { WatcherWiring } from './watcherFactory';

vi.mock('./initialization', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  buildTemplateEngineAndCustomMapLib: vi.fn().mockResolvedValue({
    templateEngine: undefined,
    customMapLib: undefined,
  }),
}));
vi.mock('../api/executeReindex', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  executeReindex: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./embeddingReload', () => ({ checkEmbeddingReload: vi.fn() }));
vi.mock('../watcher/changeSource/restart', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  exitingRestarter: vi.fn(),
}));

const OLD = makeConfig();
const NEW = {
  ...makeConfig(),
  embedding: {
    provider: 'bedrock',
    model: 'us.cohere.embed-v4:0',
    alertUrl: 'http://alert/new',
    tokensPerMinute: 250_000,
    concurrency: 7,
  },
  vectorStore: { url: 'http://localhost', collectionName: 'new' },
  configWatch: { reindex: 'rules' },
} as unknown as JeevesWatcherConfig;

/** Reload OLD into NEW with the given restarter. */
async function reload(
  restart: ReturnType<typeof vi.fn> | undefined,
  configPath = '/c.json',
) {
  const { factories } = makeDeps(NEW);
  const updateRules = vi.fn();
  const processor = { updateRules } as unknown as WatcherProcessor;
  const logger = pino({ level: 'silent' });
  const error = vi.spyOn(logger, 'error');
  const info = vi.spyOn(logger, 'info');
  const updateLimits = vi.fn();
  const setConcurrency = vi.fn();
  const state = { config: OLD };
  await reloadConfig(state, {
    configPath,
    factories,
    queue: {} as never,
    processor,
    logger,
    runtimeOptions: {},
    wiring: (restart ? { restarter: { restart } } : {}) as WatcherWiring,
    embeddingLimits: {
      limiter: { updateLimits },
      queues: [{ setConcurrency }],
    },
  });
  return {
    state,
    updateRules,
    error,
    info,
    factories,
    logger,
    updateLimits,
    setConcurrency,
  };
}

describe('reloadConfig and the embedding check', () => {
  beforeEach(() => {
    vi.mocked(executeReindex).mockClear();
    vi.mocked(checkEmbeddingReload).mockReset();
  });

  it(
    'restarts with the cause and deferred work, running nothing here',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A change of embedding model restarts the service but the reindex it needs never runs.',
      },
    },
    async () => {
      vi.mocked(checkEmbeddingReload).mockResolvedValue({
        action: 'restart',
        deferred: { reindex: 'rules', sourcesFrom: 'old' },
      });
      const restart = vi.fn();
      const { state, updateRules, factories, logger, updateLimits } =
        await reload(restart);

      expect(checkEmbeddingReload).toHaveBeenCalledWith(
        OLD,
        NEW,
        factories,
        logger,
      );
      expect(restart).toHaveBeenCalledExactlyOnceWith({
        cause: 'embedding-config-changed',
        reindex: 'rules',
        sourcesFrom: 'old',
      });
      expect(updateLimits).not.toHaveBeenCalled();
      expect(updateRules).not.toHaveBeenCalled();
      expect(executeReindex).not.toHaveBeenCalled();
      expect(state.config).toBe(OLD);
    },
  );

  it(
    'refuses: logs the reason and keeps the running sections, applying the rest',
    {
      meta: {
        harm: 'outage',
        catches:
          'A config change with an unusable embedding setting stops indexing.',
      },
    },
    async () => {
      vi.mocked(checkEmbeddingReload).mockResolvedValue({
        action: 'refuse',
        reason: 'Collection "new" holds vectors of 3 dimensions.',
      });
      const restart = vi.fn();
      const { state, updateRules, error, updateLimits, setConcurrency } =
        await reload(restart);

      expect(restart).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalledOnce();
      const [, message] = error.mock.calls[0] as unknown as [unknown, string];
      expect(message).toContain('refused');
      expect(message).toContain(
        'Collection "new" holds vectors of 3 dimensions.',
      );
      expect(state.config.embedding).toEqual({
        ...OLD.embedding,
        alertUrl: 'http://alert/new',
        tokensPerMinute: 250_000,
        concurrency: 7,
      });
      expect(updateLimits).toHaveBeenCalledExactlyOnceWith({
        rateLimitPerMinute: undefined,
        tokensPerMinute: 250_000,
      });
      expect(setConcurrency).toHaveBeenCalledExactlyOnceWith(7);
      expect(state.config.vectorStore).toBe(OLD.vectorStore);
      expect(state.config.configWatch).toEqual({ reindex: 'rules' });
      expect(updateRules).toHaveBeenCalled();
      expect(executeReindex).toHaveBeenCalledWith(expect.anything(), {
        scope: 'rules',
      });
    },
  );
});
