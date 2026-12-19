/**
 * @module app/embeddingReload
 * The config reload's embedding check (0.24.0 Design 10): when the embedding or vectorStore section changed, run the new embedding's start checks (the provider's own, with the probe) and read the collection the new config names, then refuse the change or restart for it, with the deferred reindex the target collection needs. Network I/O through the factories.
 */

import { isDeepStrictEqual } from 'node:util';

import type { ConfigWatchReindexScope } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import type { JeevesWatcherConfig } from '../config/types';
import { normalizeError } from '../util/normalizeError';
import {
  configuredEmbedding,
  embeddingMismatch,
} from '../vectorStore/collectionEmbedding';
import type { JeevesWatcherFactories } from './factories';

/** What a reload does about its embedding and vectorStore sections. */
export type EmbeddingReloadDecision =
  | { action: 'none' }
  | { action: 'refuse'; reason: string }
  | { action: 'restart'; reindex?: ConfigWatchReindexScope };

/** What the check needs. */
export type EmbeddingReloadDeps = Pick<
  JeevesWatcherFactories,
  'createEmbeddingProvider' | 'readCollectionEmbedding'
>;

/** The embedding settings a restart is needed for (`alertUrl` is read live). */
function startSettings(config: JeevesWatcherConfig): unknown[] {
  return [{ ...config.embedding, alertUrl: undefined }, config.vectorStore];
}

/**
 * Whether a reload changed the settings the embedding and vector store
 * are built from at start.
 *
 * @param oldConfig - The config the process runs on.
 * @param newConfig - The reloaded config.
 * @returns True when a restart or a refusal is due.
 */
export function embeddingSettingsChanged(
  oldConfig: JeevesWatcherConfig,
  newConfig: JeevesWatcherConfig,
): boolean {
  return !isDeepStrictEqual(startSettings(oldConfig), startSettings(newConfig));
}

/**
 * Decide what a reload does about a changed embedding or vectorStore
 * section: refuse it when the new embedding fails its start checks, when
 * the collection it names holds another size or embedding, or when Qdrant
 * cannot be read; otherwise restart, with a `full` reindex for a new
 * collection, none when the collection is kept, and `configWatch.reindex`
 * when switching to another existing collection.
 *
 * @param oldConfig - The config the process runs on.
 * @param newConfig - The reloaded config.
 * @param deps - The embedding and collection factories.
 * @param logger - Passed to the probe provider.
 * @returns The decision.
 */
export async function checkEmbeddingReload(
  oldConfig: JeevesWatcherConfig,
  newConfig: JeevesWatcherConfig,
  deps: EmbeddingReloadDeps,
  logger: pino.Logger,
): Promise<EmbeddingReloadDecision> {
  if (!embeddingSettingsChanged(oldConfig, newConfig))
    return { action: 'none' };

  let dimensions: number;
  try {
    const provider = deps.createEmbeddingProvider(newConfig.embedding, logger);
    await provider.init?.();
    dimensions = provider.dimensions;
  } catch (error) {
    return {
      action: 'refuse',
      reason: `The new embedding config fails the start check: ${normalizeError(error).message}`,
    };
  }

  const target = newConfig.vectorStore;
  let state;
  try {
    state = await deps.readCollectionEmbedding(target);
  } catch (error) {
    return {
      action: 'refuse',
      reason: `Qdrant could not be read for collection "${target.collectionName}" at ${target.url}: ${normalizeError(error).message}`,
    };
  }
  if (state === undefined) return { action: 'restart', reindex: 'full' };

  const mismatch = embeddingMismatch(
    target.collectionName,
    state,
    configuredEmbedding(newConfig.embedding, dimensions),
  );
  if (mismatch !== undefined) return { action: 'refuse', reason: mismatch };

  const current = oldConfig.vectorStore;
  if (
    current.url === target.url &&
    current.collectionName === target.collectionName
  ) {
    return { action: 'restart' };
  }
  return {
    action: 'restart',
    reindex: newConfig.configWatch?.reindex ?? 'issues',
  };
}
