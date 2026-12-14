/**
 * @module api/catalog/collectionInfoCache
 * Cached collection figures for `GET /status` (#317): `status` answers from the last figures read and refreshes them in the background, so a slow Qdrant never delays the reply.
 */

/** The collection figures `status` reports. */
export interface CollectionFigures {
  /** Indexed points. */
  pointCount: number;
  /** Vector dimensions. */
  dimensions: number;
}

/** What {@link CollectionInfoCache.read} answers. */
export interface CollectionSnapshot extends CollectionFigures {
  /** Milliseconds since the figures were read. */
  ageMs: number;
  /** Why the figures may be out of date: the last read failed, or a read is slow. */
  error?: string;
}

/** Timing of {@link CollectionInfoCache}. */
export interface CollectionInfoCacheOptions {
  /** Figures older than this start a background read (default 10 s). */
  refreshMs?: number;
  /** How long the first `read` waits for figures (default 500 ms). */
  firstReadWaitMs?: number;
  /** A read running longer than this is reported as slow (default 3 s). */
  slowMs?: number;
  /** Clock (tests). */
  now?: () => number;
}

/** Message of a failed or timed-out first read. */
export const COLLECTION_INFO_UNAVAILABLE =
  'The collection figures could not be read in time.';

/**
 * Serves collection figures without waiting on the vector store once any
 * figures are known. At most one read runs at a time.
 */
export class CollectionInfoCache {
  private figures?: CollectionFigures;
  private readAt = 0;
  private lastError?: string;
  private inFlight?: Promise<void>;
  private inFlightSince = 0;
  private readonly refreshMs: number;
  private readonly firstReadWaitMs: number;
  private readonly slowMs: number;
  private readonly now: () => number;

  /**
   * @param fetch - Reads the figures from the vector store.
   * @param options - Timing.
   */
  constructor(
    private readonly fetch: () => Promise<CollectionFigures>,
    options: CollectionInfoCacheOptions = {},
  ) {
    this.refreshMs = options.refreshMs ?? 10_000;
    this.firstReadWaitMs = options.firstReadWaitMs ?? 500;
    this.slowMs = options.slowMs ?? 3_000;
    this.now = options.now ?? Date.now;
  }

  /**
   * The cached figures with their age, starting a background read when they
   * are stale. Before any figures are known, waits up to `firstReadWaitMs`
   * for the first read.
   *
   * @returns The snapshot.
   * @throws When no figures are known by then (the read failed or is slow).
   */
  async read(): Promise<CollectionSnapshot> {
    const now = this.now();
    if (
      !this.inFlight &&
      (!this.figures || now - this.readAt >= this.refreshMs)
    )
      this.refresh();
    const figures = this.figures ?? (await this.firstFigures());
    if (!figures) throw new Error(COLLECTION_INFO_UNAVAILABLE);
    const error =
      this.lastError ??
      (this.inFlight && this.now() - this.inFlightSince >= this.slowMs
        ? `Reading the collection figures has taken over ${String(this.slowMs)} ms.`
        : undefined);
    return {
      ...figures,
      ageMs: this.now() - this.readAt,
      ...(error ? { error } : {}),
    };
  }

  /** The figures once the running first read ends, or after the wait. */
  private async firstFigures(): Promise<CollectionFigures | undefined> {
    let timer: NodeJS.Timeout | undefined;
    await Promise.race([
      this.inFlight,
      new Promise((resolve) => {
        timer = setTimeout(resolve, this.firstReadWaitMs);
      }),
    ]);
    clearTimeout(timer);
    return this.figures;
  }

  /** Start one background read; it records figures or the error. */
  private refresh(): void {
    this.inFlightSince = this.now();
    this.inFlight = this.fetch()
      .then(({ pointCount, dimensions }) => {
        this.figures = { pointCount, dimensions };
        this.readAt = this.now();
        this.lastError = undefined;
      })
      .catch((error: unknown) => {
        this.lastError = `Reading the collection figures failed: ${error instanceof Error ? error.message : String(error)}`;
      })
      .finally(() => {
        this.inFlight = undefined;
      });
  }
}
