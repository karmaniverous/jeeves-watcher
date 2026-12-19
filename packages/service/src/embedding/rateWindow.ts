/**
 * @module embedding/rateWindow
 * Sliding 60-second window counting units (items or tokens), so no 60 s span holds more than the limit: matches per-minute provider quotas. Background requests leave a reserve free for interactive ones (search); a grant can be replaced by the actual count, and the limit changed live. Pure; reads only the times it is given.
 */

/** Length of the rate window, in ms. */
export const RATE_WINDOW_MS = 60_000;

/** Share of the limit kept free of background requests for interactive ones. */
const INTERACTIVE_RESERVE_SHARE = 0.1;

/** One grant: `units` taken at `atMs`. */
export interface RateGrant {
  /** When the units were taken. */
  readonly atMs: number;
  /** Units taken (replaced by {@link RateWindow.adjust}). */
  units: number;
}

/**
 * Units taken in the last {@link RATE_WINDOW_MS}, capped at `limit`. Unlike
 * a token bucket (which lets a full bucket plus a minute's refill through
 * in the first minute), any 60 s span holds at most `limit` units.
 *
 * Capacity frees only as grants leave the window, so a window that
 * background requests keep full frees it in bursts up to 60 s apart. Those
 * requests therefore stop at {@link RateWindow.backgroundLimit}: the
 * reserve above it (10% of the limit, at most `maxReserve`, none when the
 * limit is 1) is left for interactive requests, so a search never waits
 * behind a reindex.
 */
export class RateWindow {
  /** Most units any 60 s span may hold (a whole number, at least 1). */
  limit = 1;

  /** Most units a 60 s span may hold once a background request is taken. */
  backgroundLimit = 1;

  private readonly maxReserve: number;
  private readonly grants: RateGrant[] = [];
  private used = 0;

  /**
   * @param perMinute - Units per minute; rounded down, at least 1.
   * @param maxReserve - Most units kept for interactive requests.
   */
  constructor(perMinute: number, maxReserve: number) {
    this.maxReserve = maxReserve;
    this.setLimit(perMinute);
  }

  /**
   * Change the limit. The grants of the last 60 s stay, so a lower limit
   * holds new requests until usage falls under it.
   *
   * @param perMinute - Units per minute; rounded down, at least 1.
   */
  setLimit(perMinute: number): void {
    this.limit = Math.max(1, Math.floor(perMinute));
    const reserve = Math.min(
      this.maxReserve,
      Math.ceil(this.limit * INTERACTIVE_RESERVE_SHARE),
      this.limit - 1,
    );
    this.backgroundLimit = this.limit - reserve;
  }

  /**
   * Most units one request may take: the limit for an interactive request,
   * {@link RateWindow.backgroundLimit} otherwise.
   *
   * @param interactive - Whether the request may use the reserve.
   * @returns The capacity in units.
   */
  capacity(interactive: boolean): number {
    return interactive ? this.limit : this.backgroundLimit;
  }

  /**
   * Milliseconds until `units` more fit in the window (0 if they fit now).
   * A request over the capacity (one text over the token limit, or a
   * request split before the limit was lowered) waits for an empty window.
   *
   * @param units - Units wanted.
   * @param nowMs - Current time.
   * @param interactive - Whether the request may use the reserve.
   * @returns The wait in ms.
   */
  waitMs(units: number, nowMs: number, interactive = false): number {
    this.expire(nowMs);
    const capacity = this.capacity(interactive);
    let excess = Math.min(this.used + units - capacity, this.used);
    if (excess <= 0) return 0;
    for (const grant of this.grants) {
      excess -= grant.units;
      if (excess <= 0) return grant.atMs + RATE_WINDOW_MS - nowMs;
    }
    // Not reached: excess is at most `used`, the sum of the grants.
    return 0;
  }

  /**
   * Record `units` taken at `nowMs` (call when {@link waitMs} is 0).
   *
   * @param units - Units taken.
   * @param nowMs - Current time.
   * @returns The grant, for {@link RateWindow.adjust}.
   */
  take(units: number, nowMs: number): RateGrant {
    const grant: RateGrant = { atMs: nowMs, units };
    this.grants.push(grant);
    this.used += units;
    return grant;
  }

  /**
   * Replace a grant's units by the actual count, if it is still in the
   * window: an over-estimate frees budget at once.
   *
   * @param grant - A grant {@link take} returned.
   * @param units - The actual count.
   * @returns The units freed (negative when the count is higher; 0 when the grant has left the window).
   */
  adjust(grant: RateGrant, units: number): number {
    if (!this.grants.includes(grant)) return 0;
    const freed = grant.units - units;
    this.used -= freed;
    grant.units = units;
    return freed;
  }

  /** Drop grants older than the window. */
  private expire(nowMs: number): void {
    let expired = 0;
    for (const grant of this.grants) {
      if (grant.atMs + RATE_WINDOW_MS > nowMs) break;
      this.used -= grant.units;
      expired++;
    }
    this.grants.splice(0, expired);
  }
}
