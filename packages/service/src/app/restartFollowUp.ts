/**
 * @module app/restartFollowUp
 * The work a config reload hands to the restarted process (D196, 0.24.0 Design 10), run in the background once the start's initial scan is done and its file queue has drained, never once the app is stopping: the deferred `configWatch.reindex`, then the source documents of the collection it left, re-retrieved into the new one. Reports whether it ran to the end, so the restart record is kept for the next start otherwise. Qdrant and callback I/O; failures are logged.
 */

import type { ReindexDepsSource } from '../api/executeReindex';
import type { InitialScanTracker } from '../api/InitialScanTracker';
import { runSourceScope } from '../api/reindexSourceScopes';
import { reindexConcurrency } from '../api/reindexWork';
import { discoverIndexedSources } from '../api/sourceDiscovery';
import type { EventQueue } from '../queue';
import { normalizeError } from '../util/normalizeError';
import { collectionScroller } from '../vectorStore/collectionScroller';
import type { VectorStore } from '../vectorStore/types';
import type { DeferredRestartWork } from '../watcher/changeSource/restart';
import { runConfigReindex } from './configReload';

/** What the follow-up needs from the app. */
export interface RestartFollowUpDeps extends ReindexDepsSource {
  /** The initial scan the work waits for. */
  scanTracker: Pick<InitialScanTracker, 'whenComplete'>;
  /** The file queue the work waits to drain; shutting down once the app stops. */
  fileQueue: Pick<EventQueue, 'drain' | 'isShuttingDown'>;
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
  if (!sourceQueue) {
    logger.info({ from }, 'No source queue: no source documents to carry over');
    return;
  }
  const config = deps.getConfig();
  if (from === config.vectorStore.collectionName) {
    logger.info(
      { from },
      'The source documents are already in the collection in use; nothing to carry over',
    );
    return;
  }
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
  if (found.targets.length === 0) {
    logger.info({ from }, 'No source documents to carry over');
    return;
  }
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
 * Wait for the start to settle: the initial scan done and the file queue
 * drained. A stop also drains the queue, so a stopped queue means no.
 *
 * @param deps - Scan tracker and file queue.
 * @returns Whether the app is still running.
 */
async function startSettled(deps: RestartFollowUpDeps): Promise<boolean> {
  await deps.scanTracker.whenComplete();
  await deps.fileQueue.drain();
  return !deps.fileQueue.isShuttingDown();
}

/**
 * Run a restart's deferred work once the start has settled. Each item's
 * failure is logged and does not stop the other; nothing more starts once
 * the app is stopping.
 *
 * @param work - The record's deferred work.
 * @param deps - App dependencies.
 * @returns True when the work ran to the end (failures included), false
 *   when the app stopped first.
 */
export async function runRestartFollowUp(
  work: DeferredRestartWork,
  deps: RestartFollowUpDeps,
): Promise<boolean> {
  const { reindex, sourcesFrom } = work;
  if (reindex === undefined && sourcesFrom === undefined) return true;
  if (!(await startSettled(deps))) return false;
  if (reindex !== undefined) {
    await runConfigReindex(deps, reindex).catch((error: unknown) => {
      deps.logger.error(
        { err: normalizeError(error), scope: reindex },
        'Config reindex deferred to the restart failed',
      );
    });
  }
  if (sourcesFrom !== undefined && !deps.fileQueue.isShuttingDown()) {
    await carrySources(sourcesFrom, deps).catch((error: unknown) => {
      deps.logger.error(
        { err: normalizeError(error), from: sourcesFrom },
        'Carrying source documents into the new collection failed',
      );
    });
  }
  return !deps.fileQueue.isShuttingDown();
}
