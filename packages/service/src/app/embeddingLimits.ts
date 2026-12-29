/**
 * @module app/embeddingLimits
 * The embedding keys a reload applies live (0.24.0 Design 11, D223): `rateLimitPerMinute` and `tokensPerMinute` go to the shared limiter, `concurrency` to the file and source queues, and `alertUrl` is read at each transition. They sit outside the embedding's identity, so changing them never restarts the service. No I/O.
 */

import { EMBEDDING_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import type { EmbeddingConfig } from '../config/types';
import type { RateLimitedEmbeddingProvider } from '../embedding/rateLimitedProvider';

/** Embedding keys a reload applies without a restart. */
const LIVE_KEYS = [
  'alertUrl',
  'rateLimitPerMinute',
  'tokensPerMinute',
  'concurrency',
] as const;

/** What the live limits are applied to. */
export interface EmbeddingLimitTargets {
  /** The shared rate limiter. */
  limiter?: Pick<RateLimitedEmbeddingProvider, 'updateLimits'>;
  /** The file and source queues (their concurrency). */
  queues: ({ setConcurrency: (concurrency: number) => void } | undefined)[];
}

/** Whether a key is one of the live keys. */
function isLive(key: string): boolean {
  return (LIVE_KEYS as readonly string[]).includes(key);
}

/**
 * The embedding settings the start builds from: the section without its
 * live keys.
 *
 * @param embedding - The embedding section.
 * @returns A copy without the live keys.
 */
export function withoutLiveKeys(
  embedding: EmbeddingConfig,
): Partial<EmbeddingConfig> {
  return Object.fromEntries(
    Object.entries(embedding).filter(([key]) => !isLive(key)),
  );
}

/**
 * The running embedding with a reload's live keys: what a refused reload
 * keeps.
 *
 * @param running - The embedding the process runs on.
 * @param reloaded - The reloaded embedding.
 * @returns The running section with the reloaded live keys (unset where the reload unset them).
 */
export function withLiveKeys(
  running: EmbeddingConfig,
  reloaded: EmbeddingConfig,
): EmbeddingConfig {
  const live = Object.entries(reloaded).filter(([key]) => isLive(key));
  const merged: Partial<EmbeddingConfig> = {
    ...withoutLiveKeys(running),
    ...Object.fromEntries(live),
  };
  return merged as EmbeddingConfig;
}

/**
 * Apply a reload's live limits: the per-minute limits to the limiter
 * (which logs a change) and a changed concurrency to both queues.
 *
 * @param running - The embedding the process ran on.
 * @param reloaded - The reloaded embedding.
 * @param targets - The limiter and the queues.
 * @param logger - Logs a concurrency change.
 */
export function applyEmbeddingLimits(
  running: EmbeddingConfig,
  reloaded: EmbeddingConfig,
  targets: EmbeddingLimitTargets,
  logger: pino.Logger,
): void {
  targets.limiter?.updateLimits({
    rateLimitPerMinute: reloaded.rateLimitPerMinute,
    tokensPerMinute: reloaded.tokensPerMinute,
  });
  const old = running.concurrency ?? EMBEDDING_DEFAULTS.concurrency;
  const concurrency = reloaded.concurrency ?? EMBEDDING_DEFAULTS.concurrency;
  if (old === concurrency) return;
  for (const queue of targets.queues) queue?.setConcurrency(concurrency);
  logger.info(
    { concurrency: { old, new: concurrency } },
    'Embedding limits updated',
  );
}
