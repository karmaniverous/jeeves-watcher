import type pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { stub } from '../test/stub';
import type { JeevesWatcherFactories } from './factories';
import { initEmbeddingAndStore } from './initEmbeddingAndStore';

const BASE_CONFIG = stub<JeevesWatcherConfig>({
  embedding: { provider: 'mock', model: 'm' },
  vectorStore: { url: 'http://localhost:6333', collectionName: 'c' },
});

describe('initEmbeddingAndStore', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'fails the start when the provider start check fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The service starts with an embedding model that does not work.',
      },
    },
    async () => {
      const factories = stub<JeevesWatcherFactories>({
        createEmbeddingProvider: vi.fn(() => ({
          dimensions: 1,
          embed: vi.fn(),
          init: () => Promise.reject(new Error('probe failed')),
        })),
        createVectorStoreClient: vi.fn(),
      });
      const fatal = vi.fn();
      await expect(
        initEmbeddingAndStore(
          BASE_CONFIG,
          factories,
          stub<pino.Logger>({
            fatal,
          }),
        ),
      ).rejects.toThrow('probe failed');
      expect(fatal).toHaveBeenCalledTimes(1);
      expect(factories.createVectorStoreClient).not.toHaveBeenCalled();
    },
  );
});
