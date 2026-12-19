/**
 * @module app/restartFollowUp
 * The work a config reload hands to the restarted process (D196, 0.24.0 Design 10), run in the background once the start's initial scan is done and its file queue has drained: the deferred `configWatch.reindex`, then the source documents of the collection it left, re-retrieved into the new one. Qdrant and callback I/O; failures are logged.
 */

import type { ReindexDepsSource } from '../api/executeReindex';
import { runSourceScope } from '../api/reindexSourceScopes';
import { reindexConcurrency } from '../api/reindexWork';
import { discoverIndexedSources } from '../api/sourceDiscovery';
import { normalizeError } from '../util/normalizeError';
import { collectionScroller } from '../vectorStore/collectionScroller';
import type { VectorStore } from '../vectorStore/types';
import type { DeferredRestartWork } from '../watcher/changeSource/restart';
import { runConfigReindex } from './configReload';

/** What the follow-up needs from the app. */
export interface RestartFollowUpDeps extends ReindexDepsSource {
  /** Resolves once the initial scan is done and the file queue has drained. */
  settled: () => Promise<void>;
  /** Reads another collection on the configured Qdrant (tests). */
  openCollection?: (name: string) => Pick<VectorStore, 'scrollPage'>;
}

/**
 * Carry the source documents of the collection the process left into its
 * new collection: each is re-retrieved through its callback and embedded
 * (forced), through the notify queue. Files need no carrying: the start's
 * scan embeds every file into the new collection.
 *
 * @param from - The collection left.
 * @param deps - Config, logger, notify queue and collection reader.
 */
async function carrySources(
  from: string,
  deps: RestartFollowUpDeps,
): Promise<void> {
  const { logger, sourceQueue } = deps;
  if (!sourceQueue) return;
  const config = deps.getConfig();
  const open =
    deps.openCollection ??
    ((name: string) => collectionScroller(config.vectorStore, name));
  const found = await discoverIndexedSources(open(from));
  const untargeted = found.total - found.targets.length;
  if (untargeted > 0) {
    logger.warn(
      { from, untargeted },
      'Source documents without a stored rule cannot be carried over; notify them again',
    );
  }
  if (found.targets.length === 0) return;
  logger.info(
    { from, documents: found.targets.length },
    'Carrying source documents into the new collection',
  );
  const { counts, failed } = await runSourceScope(
    { ...found, queue: sourceQueue, force: true },
    {
      concurrency: reindexConcurrency(config),
      logger,
      onProcessed: () => undefined,
    },
  );
  logger.info(
    { from, ...counts, ...(failed.length > 0 ? { failed } : {}) },
    'Carried source documents into the new collection',
  );
}

/**
 * Run a restart's deferred work once the start has settled. Each item's
 * failure is logged; neither stops the other.
 *
 * @param work - The record's deferred work.
 * @param deps - App dependencies.
 */
export async function runRestartFollowUp(
  work: DeferredRestartWork,
  deps: RestartFollowUpDeps,
): Promise<void> {
  const { reindex, sourcesFrom } = work;
  if (reindex === undefined && sourcesFrom === undefined) return;
  await deps.settled();
  if (reindex !== undefined) {
    await runConfigReindex(deps, reindex).catch((error: unknown) => {
      deps.logger.error(
        { err: normalizeError(error), scope: reindex },
        'Config reindex deferred to the restart failed',
      );
    });
  }
  if (sourcesFrom !== undefined) {
    await carrySources(sourcesFrom, deps).catch((error: unknown) => {
      deps.logger.error(
        { err: normalizeError(error), from: sourcesFrom },
        'Carrying source documents into the new collection failed',
      );
    });
  }
}
