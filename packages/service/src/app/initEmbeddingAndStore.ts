/**
 * @module app/initEmbeddingAndStore
 * Start-time setup of the embedding provider (its own check, the shared rate limiter, health) and the vector store (the collection and its recorded embedding). Network I/O through the factories.
 */

import { ROOT_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import type { JeevesWatcherConfig } from '../config/types';
import {
  EmbeddingHealth,
  type EmbeddingTransition,
} from '../embedding/EmbeddingHealth';
import {
  embeddingPauseCeilingMs,
  RateLimitedEmbeddingProvider,
} from '../embedding/rateLimitedProvider';
import { normalizeError } from '../util/normalizeError';
import { configuredEmbedding } from '../vectorStore/collectionEmbedding';
import type { JeevesWatcherFactories } from './factories';

/**
 * Initialize embedding provider and vector store. The provider is wrapped
 * once in the shared {@link RateLimitedEmbeddingProvider}, so every consumer
 * (watch queue, reindex, search) draws from the same per-item budget.
 */
export async function initEmbeddingAndStore(
  config: JeevesWatcherConfig,
  factories: JeevesWatcherFactories,
  logger: pino.Logger,
  onTransition?: (transition: EmbeddingTransition) => void,
) {
  let embeddingProvider;
  try {
    const provider = factories.createEmbeddingProvider(
      config.embedding,
      logger,
    );
    // A provider's own start check (Bedrock's probe embedding).
    await provider.init?.();
    embeddingProvider = new RateLimitedEmbeddingProvider(provider, {
      rateLimitPerMinute: config.embedding.rateLimitPerMinute,
      tokensPerMinute: config.embedding.tokensPerMinute,
      maxBackoffMs: embeddingPauseCeilingMs(
        config.maxBackoffMs ?? ROOT_DEFAULTS.maxBackoffMs,
      ),
      logger,
    });
  } catch (error) {
    logger.fatal(
      { err: normalizeError(error) },
      'Failed to create embedding provider',
    );
    throw error;
  }

  const vectorStore = factories.createVectorStoreClient(
    config.vectorStore,
    embeddingProvider.dimensions,
    logger,
  );
  // A new collection records the embedding; an existing one must match it.
  await vectorStore.ensureCollection(
    configuredEmbedding(config.embedding, embeddingProvider.dimensions),
  );

  // Health wraps the shared limiter, so every consumer's calls count (D86).
  const embeddingHealth = new EmbeddingHealth(embeddingProvider, {
    logger,
    onTransition,
  });
  return {
    embeddingProvider: embeddingHealth,
    embeddingHealth,
    embeddingLimiter: embeddingProvider,
    vectorStore,
  };
}
