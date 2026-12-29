import type { CollectionEmbedding } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import type { EmbeddingProvider } from '../embedding';
import { stub } from '../test/stub';
import {
  checkEmbeddingReload,
  type EmbeddingReloadDeps,
} from './embeddingReload';

const logger = pino({ level: 'silent' });

const OLD = stub<JeevesWatcherConfig>({
  embedding: {
    provider: 'gemini',
    model: 'gemini-embedding-001',
    dimensions: 3072,
  },
  vectorStore: { url: 'http://q:6333', collectionName: 'old' },
});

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
    createEmbeddingProvider: vi.fn((config: { dimensions?: number }) =>
      stub<EmbeddingProvider>({
        dimensions: config.dimensions ?? 0,
        init,
        ...provider,
      }),
    ),
    readCollectionEmbedding: vi.fn(() => Promise.resolve(state)),
  };
}

describe('checkEmbeddingReload', () => {
  it(
    'refuses when the probe fails',
    {
      meta: {
        harm: 'outage',
        catches: 'A model that does not work replaces one that does.',
      },
    },
    async () => {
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
    },
  );

  it(
    'refuses a collection recorded with another model',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Vectors of two models end up in one collection, so searches return nonsense.',
      },
    },
    async () => {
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
    },
  );

  it(
    'reindexes after a move to another collection that exists',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The service moves to a collection built earlier and never brings it up to date.',
      },
    },
    async () => {
      expect(
        await checkEmbeddingReload(
          OLD,
          changed(
            BEDROCK,
            { collectionName: 'b' },
            { configWatch: { reindex: 'full' } },
          ),
          deps({ size: 1536, recorded: RECORDED }),
          logger,
        ),
      ).toEqual({ action: 'restart', deferred: { reindex: 'full' } });
    },
  );

  it(
    'restarts with no reindex when the collection is kept',
    {
      meta: {
        harm: 'money',
        catches:
          'A change that keeps the collection embeds every document again.',
      },
    },
    async () => {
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
    },
  );
});
