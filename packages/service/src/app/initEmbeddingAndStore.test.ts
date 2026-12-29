import type pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import type { JeevesWatcherFactories } from './factories';
import { initEmbeddingAndStore } from './initEmbeddingAndStore';

const BASE_CONFIG = {
  embedding: { provider: 'mock', model: 'm' },
  vectorStore: { url: 'http://localhost:6333', collectionName: 'c' },
} as JeevesWatcherConfig;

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
      const factories = {
        createEmbeddingProvider: vi.fn(() => ({
          dimensions: 1,
          embed: vi.fn(),
          init: () => Promise.reject(new Error('probe failed')),
        })),
        createVectorStoreClient: vi.fn(),
      } as unknown as JeevesWatcherFactories;
      const fatal = vi.fn();
      await expect(
        initEmbeddingAndStore(BASE_CONFIG, factories, {
          fatal,
        } as unknown as pino.Logger),
      ).rejects.toThrow('probe failed');
      expect(fatal).toHaveBeenCalledTimes(1);
      expect(factories.createVectorStoreClient).not.toHaveBeenCalled();
    },
  );
});
