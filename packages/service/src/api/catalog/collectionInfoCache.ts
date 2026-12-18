/**
 * @module api/catalog/collectionInfoCache
 * Cached collection figures for `GET /status` (#317): `status` answers from the last figures read, so a slow Qdrant never delays the reply beyond a short wait.
 */

import type { CollectionEmbedding } from '@karmaniverous/jeeves-watcher-core';

/** The collection figures `status` reports. */
export interface CollectionFigures {
  /** Indexed points. */
  pointCount: number;
  /** Vector dimensions. */
  dimensions: number;
  /** The embedding the collection records (0.24.0 Design 4). */
  embedding?: CollectionEmbedding;
}

/** What {@link CollectionInfoCache.read} answers. */
export interface CollectionSnapshot extends CollectionFigures {
  /** Milliseconds since the figures were read. */
  ageMs: number;
  /** Why the figures may be out of date: the last read failed, or a read is slow. */
  error?: string;
}

/** Timing and reporting of {@link CollectionInfoCache}. */
export interface CollectionInfoCacheOptions {
  /** Figures older than this start a new read (default 10 s). */
  refreshMs?: number;
  /** How long a `read` that starts a read, or has no figures yet, waits for it (default 500 ms). */
  readWaitMs?: number;
  /** A read running longer than this is reported as slow (default 3 s). */
  slowMs?: number;
  /** Called with the cause when a read fails after the last one succeeded. */
  onReadFailed?: (error: unknown) => void;
  /** Monotonic clock in ms (tests); the default never steps back. */
  now?: () => number;
}

/** Message of a `read` that has no figures to answer with. */
export const COLLECTION_INFO_UNAVAILABLE =
  'The collection figures could not be read.';

/** `error` when the last read failed. Fixed text: `status` needs no API key, so the store's own message (hosts, ports) stays in the log. */
export const COLLECTION_READ_FAILED =
  'The last read of the collection figures failed.';

/**
 * Serves collection figures without waiting long on the vector store. A
 * `read` that finds the figures stale starts one read and waits up to
 * `readWaitMs` for it, so a quick answer (or quick failure) shows in the
 * same reply; a slower read finishes in the background. At most one read
 * runs at a time.
 */
export class CollectionInfoCache {
  private figures?: CollectionFigures;
  private readAt = 0;
  private lastError?: unknown;
  private failed = false;
  private inFlight?: Promise<void>;
  private inFlightSince = 0;
  private readonly refreshMs: number;
  private readonly readWaitMs: number;
  private readonly slowMs: number;
  private readonly onReadFailed?: (error: unknown) => void;
  private readonly now: () => number;

  /**
   * @param fetch - Reads the figures from the vector store.
   * @param options - Timing and reporting.
   */
  constructor(
    private readonly fetch: () => Promise<CollectionFigures>,
    options: CollectionInfoCacheOptions = {},
  ) {
    this.refreshMs = options.refreshMs ?? 10_000;
    this.readWaitMs = options.readWaitMs ?? 500;
    this.slowMs = options.slowMs ?? 3_000;
    this.onReadFailed = options.onReadFailed;
    this.now = options.now ?? (() => Math.round(performance.now()));
  }

  /**
   * The cached figures with their age. Starts a read when there are no
   * figures or they are stale, and waits up to `readWaitMs` for a read it
   * started or for the first figures.
   *
   * @returns The snapshot.
   * @throws When no figures are known by then (the read failed or is slow).
   */
  async read(): Promise<CollectionSnapshot> {
    const stale = !this.figures || this.age() >= this.refreshMs;
    const started = !this.inFlight && stale;
    if (started) this.refresh();
    if (started || !this.figures) await this.waitForRead();
    const { figures } = this;
    if (!figures)
      throw new Error(COLLECTION_INFO_UNAVAILABLE, {
        // Still reading: the wait ran out; otherwise this read's failure.
        cause: this.inFlight
          ? new Error(
              `No answer within ${String(this.readWaitMs)} ms; the read continues.`,
            )
          : this.lastError,
      });
    const error = this.failed
      ? COLLECTION_READ_FAILED
      : this.inFlight && this.now() - this.inFlightSince >= this.slowMs
        ? `Reading the collection figures has taken over ${String(this.slowMs)} ms.`
        : undefined;
    return {
      ...figures,
      ageMs: this.age(),
      ...(error ? { error } : {}),
    };
  }

  /** Milliseconds since the figures were read, never negative. */
  private age(): number {
    return Math.max(0, this.now() - this.readAt);
  }

  /** Wait for the running read to end, or `readWaitMs`. */
  private async waitForRead(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.inFlight,
      new Promise((resolve) => {
        timer = setTimeout(resolve, this.readWaitMs);
      }),
    ]);
    clearTimeout(timer);
  }

  /** Start one read; it records the figures or the failure. */
  private refresh(): void {
    this.inFlightSince = this.now();
    this.inFlight = this.fetch()
      .then(({ pointCount, dimensions, embedding }) => {
        this.figures = {
          pointCount,
          dimensions,
          ...(embedding ? { embedding } : {}),
        };
        this.readAt = this.now();
        this.failed = false;
        this.lastError = undefined;
      })
      .catch((error: unknown) => {
        if (!this.failed) this.onReadFailed?.(error);
        this.failed = true;
        this.lastError = error;
      })
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
