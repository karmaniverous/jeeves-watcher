/**
 * @module app/embeddingReload.test
 * The reload's embedding check (0.24.0 Design 10): no change (alertUrl and the limiter keys apply live), a failed start check or probe, unreadable Qdrant and a mismatched collection refuse; a new collection restarts carrying the old collection's sources (none across Qdrants), the kept collection with nothing, another matching or unmarked collection with configWatch.reindex. Fake factories, no I/O.
 */

import type { CollectionEmbedding } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import type { EmbeddingProvider } from '../embedding';
import {
  checkEmbeddingReload,
  type EmbeddingReloadDeps,
  embeddingSettingsChanged,
} from './embeddingReload';

const logger = pino({ level: 'silent' });

const OLD = {
  embedding: {
    provider: 'gemini',
    model: 'gemini-embedding-001',
    dimensions: 3072,
  },
  vectorStore: { url: 'http://q:6333', collectionName: 'old' },
} as unknown as JeevesWatcherConfig;

/** OLD with these section overrides. */
function changed(
  embedding: Record<string, unknown> = {},
  vectorStore: Record<string, unknown> = {},
  rest: Record<string, unknown> = {},
): JeevesWatcherConfig {
  return {
    ...OLD,
    ...rest,
    embedding: { ...OLD.embedding, ...embedding },
    vectorStore: { ...OLD.vectorStore, ...vectorStore },
  };
}

const BEDROCK = {
  provider: 'bedrock',
  model: 'us.cohere.embed-v4:0',
  dimensions: 1536,
};

const RECORDED: CollectionEmbedding = {
  provider: 'bedrock',
  model: 'cohere.embed-v4:0',
  dimensions: 1536,
};

/** Fake factories: a provider of `dimensions` and a collection state. */
function deps(
  state: Awaited<ReturnType<EmbeddingReloadDeps['readCollectionEmbedding']>>,
  provider: Partial<EmbeddingProvider> = {},
) {
  const init = vi.fn(() => Promise.resolve());
  return {
    init,
    createEmbeddingProvider: vi.fn(
      (config: { dimensions?: number }) =>
        ({ dimensions: config.dimensions ?? 0, init, ...provider }) as never,
    ),
    readCollectionEmbedding: vi.fn(() => Promise.resolve(state)),
  };
}

describe('embeddingSettingsChanged', () => {
  it.each([
    ['alertUrl', { alertUrl: 'http://hook' }],
    ['rateLimitPerMinute', { rateLimitPerMinute: 5 }],
    ['tokensPerMinute', { tokensPerMinute: 250_000 }],
    ['concurrency', { concurrency: 8 }],
  ])('ignores %s, which applies without a restart', (_name, live) => {
    expect(embeddingSettingsChanged(OLD, changed(live))).toBe(false);
  });

  it.each([
    ['embedding model', changed({ model: 'x' })],
    ['chunkSize', changed({ chunkSize: 10 })],
    ['batchSize', changed({ batchSize: 10 })],
    ['collectionName', changed({}, { collectionName: 'new' })],
    ['payloadIndexes', changed({}, { payloadIndexes: [] })],
  ])('sees a change of %s', (_name, config) => {
    expect(embeddingSettingsChanged(OLD, config)).toBe(true);
  });
});

describe('checkEmbeddingReload', () => {
  it('does nothing, reading nothing, when the sections are unchanged', async () => {
    const d = deps(undefined);
    expect(
      await checkEmbeddingReload(
        OLD,
        changed({}, {}, { stateDir: 'x' }),
        d,
        logger,
      ),
    ).toEqual({ action: 'none' });
    expect(d.createEmbeddingProvider).not.toHaveBeenCalled();
    expect(d.readCollectionEmbedding).not.toHaveBeenCalled();
  });

  it('refuses when the new provider cannot be built, naming the error', async () => {
    const d = deps(undefined);
    d.createEmbeddingProvider.mockImplementation(() => {
      throw new Error('Unsupported embedding provider: nope');
    });
    const decision = await checkEmbeddingReload(
      OLD,
      changed({ provider: 'nope' }),
      d,
      logger,
    );
    expect(decision).toEqual({
      action: 'refuse',
      reason:
        'The new embedding config fails the start check: Unsupported embedding provider: nope',
    });
    expect(d.readCollectionEmbedding).not.toHaveBeenCalled();
  });

  it('refuses when the probe fails', async () => {
    const d = deps(undefined);
    d.init.mockRejectedValue(new Error('AccessDeniedException'));
    const decision = await checkEmbeddingReload(
      OLD,
      changed(BEDROCK),
      d,
      logger,
    );
    expect(decision).toMatchObject({ action: 'refuse' });
    expect(d.init).toHaveBeenCalledOnce();
    expect(d.createEmbeddingProvider).toHaveBeenCalledWith(
      expect.objectContaining(BEDROCK),
      logger,
    );
  });

  it('refuses when Qdrant cannot be read, naming collection and URL', async () => {
    const d = deps(undefined);
    d.readCollectionEmbedding.mockRejectedValue(new Error('ECONNREFUSED'));
    const decision = await checkEmbeddingReload(
      OLD,
      changed(BEDROCK, { collectionName: 'new' }),
      d,
      logger,
    );
    expect(decision).toEqual({
      action: 'refuse',
      reason:
        'Qdrant could not be read for collection "new" at http://q:6333: ECONNREFUSED',
    });
    expect(d.readCollectionEmbedding).toHaveBeenCalledWith(
      expect.objectContaining({ collectionName: 'new' }),
    );
  });

  it('restarts for a new collection carrying only the sources of the old collection (the scan embeds the files)', async () => {
    expect(
      await checkEmbeddingReload(
        OLD,
        changed(BEDROCK, { collectionName: 'new' }),
        deps(undefined),
        logger,
      ),
    ).toEqual({ action: 'restart', deferred: { sourcesFrom: 'old' } });
  });

  it('carries nothing into a new collection on another Qdrant, warning', async () => {
    const warn = vi.spyOn(logger, 'warn');
    expect(
      await checkEmbeddingReload(
        OLD,
        changed(BEDROCK, { url: 'http://other:6333', collectionName: 'new' }),
        deps(undefined),
        logger,
      ),
    ).toEqual({ action: 'restart', deferred: {} });
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      { from: 'http://q:6333', to: 'http://other:6333' },
      expect.stringContaining('not carried over'),
    );
    warn.mockRestore();
  });

  it('refuses a collection of another size', async () => {
    const decision = await checkEmbeddingReload(
      OLD,
      changed(BEDROCK),
      deps({ size: 3072, recorded: undefined }),
      logger,
    );
    expect(decision).toMatchObject({ action: 'refuse' });
    expect((decision as { reason: string }).reason).toContain(
      'holds vectors of 3072 dimensions; the embedding config makes 1536',
    );
  });

  it('refuses a collection recorded with another model', async () => {
    const decision = await checkEmbeddingReload(
      OLD,
      changed(
        { ...BEDROCK, model: 'us.cohere.embed-v5:0' },
        { collectionName: 'b' },
      ),
      deps({ size: 1536, recorded: RECORDED }),
      logger,
    );
    expect((decision as { reason: string }).reason).toContain(
      'was built with bedrock model "cohere.embed-v4:0"',
    );
  });

  it('restarts with no reindex when the collection is kept', async () => {
    const old = changed(BEDROCK, { collectionName: 'b' });
    expect(
      await checkEmbeddingReload(
        old,
        changed(
          {
            ...BEDROCK,
            model: 'global.cohere.embed-v4:0',
            rateLimitPerMinute: 1800,
          },
          { collectionName: 'b' },
        ),
        deps({ size: 1536, recorded: RECORDED }),
        logger,
      ),
    ).toEqual({ action: 'restart', deferred: {} });
  });

  it('restarts with configWatch.reindex when switching to another matching collection', async () => {
    const gemini: CollectionEmbedding = {
      provider: 'gemini',
      model: 'gemini-embedding-001',
      dimensions: 3072,
    };
    const current = changed(BEDROCK, { collectionName: 'b' });
    expect(
      await checkEmbeddingReload(
        current,
        changed({}, {}, { configWatch: { reindex: 'rules' } }),
        deps({ size: 3072, recorded: gemini }),
        logger,
      ),
    ).toEqual({ action: 'restart', deferred: { reindex: 'rules' } });
    expect(
      await checkEmbeddingReload(
        current,
        changed({}, { url: 'http://other:6333', collectionName: 'b' }),
        deps({ size: 3072, recorded: undefined }),
        logger,
      ),
    ).toEqual({ action: 'restart', deferred: { reindex: 'issues' } });
  });
});
