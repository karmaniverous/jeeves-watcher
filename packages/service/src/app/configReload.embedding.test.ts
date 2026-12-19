/**
 * @module app/configReload.embedding.test
 * Config reload and the embedding check (0.24.0 Design 10): a restart decision exits through the restarter with cause embedding-config-changed and its deferred reindex, before rules or the reindex run here; a refusal logs an error and keeps the running embedding and vectorStore while the rest of the reload applies; a decision made while the file changed again is dropped for the newer reload; no change reloads as before. Mocks the check and the reindex.
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { executeReindex } from '../api/executeReindex';
import type { JeevesWatcherConfig } from '../config/types';
import type { WatcherProcessor } from '../processor';
import { makeConfig, makeDeps } from '../test/reloadHarness';
import { exitingRestarter } from '../watcher/changeSource/restart';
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
  const state = { config: OLD };
  await reloadConfig(state, {
    configPath,
    factories,
    queue: {} as never,
    processor,
    logger,
    runtimeOptions: {},
    wiring: (restart ? { restarter: { restart } } : {}) as WatcherWiring,
  });
  return { state, updateRules, error, info, factories, logger };
}

describe('reloadConfig and the embedding check', () => {
  beforeEach(() => {
    vi.mocked(executeReindex).mockClear();
    vi.mocked(checkEmbeddingReload).mockReset();
  });

  it('restarts with the cause and deferred work, running nothing here', async () => {
    vi.mocked(checkEmbeddingReload).mockResolvedValue({
      action: 'restart',
      deferred: { reindex: 'rules', sourcesFrom: 'old' },
    });
    const restart = vi.fn();
    const { state, updateRules, factories, logger } = await reload(restart);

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
    expect(updateRules).not.toHaveBeenCalled();
    expect(executeReindex).not.toHaveBeenCalled();
    expect(state.config).toBe(OLD);
  });

  it('restarts with no deferred work when the decision carries none', async () => {
    vi.mocked(checkEmbeddingReload).mockResolvedValue({
      action: 'restart',
      deferred: {},
    });
    const restart = vi.fn();
    await reload(restart);
    expect(restart).toHaveBeenCalledExactlyOnceWith({
      cause: 'embedding-config-changed',
    });
  });

  it('falls back to the exiting restarter without the app', async () => {
    vi.mocked(checkEmbeddingReload).mockResolvedValue({
      action: 'restart',
      deferred: {},
    });
    const restart = vi.fn();
    vi.mocked(exitingRestarter).mockReturnValue({ restart });
    await reload(undefined);
    expect(restart).toHaveBeenCalledOnce();
  });

  it('refuses: logs the reason and keeps the running sections, applying the rest', async () => {
    vi.mocked(checkEmbeddingReload).mockResolvedValue({
      action: 'refuse',
      reason: 'Collection "new" holds vectors of 3 dimensions.',
    });
    const restart = vi.fn();
    const { state, updateRules, error } = await reload(restart);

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
    });
    expect(state.config.vectorStore).toBe(OLD.vectorStore);
    expect(state.config.configWatch).toEqual({ reindex: 'rules' });
    expect(updateRules).toHaveBeenCalled();
    expect(executeReindex).toHaveBeenCalledWith(expect.anything(), {
      scope: 'rules',
    });
  });

  it('leaves the decision to the newer change when the file changed during the check', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'reload-')), 'config.json');
    writeFileSync(path, '{"v":1}');
    vi.mocked(checkEmbeddingReload).mockImplementation(() => {
      writeFileSync(path, '{"v":2}');
      return Promise.resolve({ action: 'restart', deferred: {} });
    });
    const restart = vi.fn();
    const { state, updateRules, info } = await reload(restart, path);
    expect(restart).not.toHaveBeenCalled();
    expect(updateRules).not.toHaveBeenCalled();
    expect(state.config).toBe(OLD);
    expect(info).toHaveBeenCalledWith(
      { configPath: path },
      expect.stringContaining('the newer change decides'),
    );
  });

  it('acts on the decision when the file is unchanged after the check', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'reload-')), 'config.json');
    writeFileSync(path, '{"v":1}');
    vi.mocked(checkEmbeddingReload).mockResolvedValue({
      action: 'restart',
      deferred: {},
    });
    const restart = vi.fn();
    await reload(restart, path);
    expect(restart).toHaveBeenCalledOnce();
  });

  it('reloads as before when nothing changed', async () => {
    vi.mocked(checkEmbeddingReload).mockResolvedValue({ action: 'none' });
    const restart = vi.fn();
    const { state, error } = await reload(restart);
    expect(restart).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(state.config).toBe(NEW);
  });
});
