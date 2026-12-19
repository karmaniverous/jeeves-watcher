/**
 * @module embedding/limiterWindows
 * The embedding limiter's two rate windows: items (`rateLimitPerMinute`) and tokens (`tokensPerMinute`, estimated from characters, then calibrated). Splits a batch so each request fits both, waits on whichever binds, and changes limits live. Pure; reads only the times it is given.
 */

import { type RateGrant, RateWindow } from './rateWindow';

/** Characters per token for the estimate before a call (conservative). */
export const CHARS_PER_TOKEN = 4;

/** Most items per minute reserved for interactive requests. */
const MAX_ITEM_RESERVE = 60;

/** Most tokens per minute reserved for interactive requests. */
const MAX_TOKEN_RESERVE = 10_000;

/** The limiter's per-minute limits; unset or 0: no window. */
export interface LimiterLimits {
  /** Items (texts) per minute. */
  rateLimitPerMinute?: number;
  /** Input tokens per minute. */
  tokensPerMinute?: number;
}

/** What one request takes. */
export interface RequestUnits {
  /** Texts. */
  items: number;
  /** Estimated input tokens. */
  tokens: number;
}

/** The grants one request took, for calibration. */
export interface RequestGrant {
  /** The token window's grant, when there is a token window. */
  tokens?: RateGrant;
}

/**
 * A text's estimated tokens: its characters at {@link CHARS_PER_TOKEN},
 * rounded up, at least 1.
 *
 * @param text - The text.
 * @returns The estimate.
 */
function textTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / CHARS_PER_TOKEN));
}

/**
 * Estimate the input tokens of texts before a call.
 *
 * @param texts - The texts.
 * @returns The estimate: the sum of each text's, at least 1 a text.
 */
export function estimateTokens(texts: string[]): number {
  return texts.reduce((sum, text) => sum + textTokens(text), 0);
}

/** A window for `perMinute` when set and positive, kept when it exists. */
function windowFor(
  current: RateWindow | undefined,
  perMinute: number | undefined,
  maxReserve: number,
): RateWindow | undefined {
  if (perMinute === undefined || perMinute <= 0) return undefined;
  if (!current) return new RateWindow(perMinute, maxReserve);
  current.setLimit(perMinute);
  return current;
}

/**
 * The item and token windows. A request waits until both fit and takes
 * from both; a batch is split so each request fits both capacities.
 */
export class LimiterWindows {
  private items: RateWindow | undefined;
  private tokens: RateWindow | undefined;
  private current: LimiterLimits = {};

  /**
   * @param limits - The starting limits.
   */
  constructor(limits: LimiterLimits) {
    this.update(limits);
  }

  /** The limits in force. */
  get limits(): LimiterLimits {
    return { ...this.current };
  }

  /**
   * Apply new limits. A window kept takes its new limit with the grants of
   * the last 60 s; a window added starts empty; one removed is dropped.
   *
   * @param limits - The new limits.
   */
  update(limits: LimiterLimits): void {
    this.items = windowFor(
      this.items,
      limits.rateLimitPerMinute,
      MAX_ITEM_RESERVE,
    );
    this.tokens = windowFor(
      this.tokens,
      limits.tokensPerMinute,
      MAX_TOKEN_RESERVE,
    );
    this.current = {
      rateLimitPerMinute: limits.rateLimitPerMinute,
      tokensPerMinute: limits.tokensPerMinute,
    };
  }

  /**
   * Split texts into requests that each fit both windows' capacity, in
   * order. A text over the token capacity goes alone.
   *
   * @param texts - The texts of one call.
   * @param interactive - Whether the requests may use the reserve.
   * @returns The requests' texts.
   */
  split(texts: string[], interactive: boolean): string[][] {
    const maxItems = this.items?.capacity(interactive) ?? Infinity;
    const maxTokens = this.tokens?.capacity(interactive) ?? Infinity;
    const requests: string[][] = [];
    let slice: string[] = [];
    let tokens = 0;
    for (const text of texts) {
      const cost = textTokens(text);
      if (
        slice.length > 0 &&
        (slice.length >= maxItems || tokens + cost > maxTokens)
      ) {
        requests.push(slice);
        slice = [];
        tokens = 0;
      }
      slice.push(text);
      tokens += cost;
    }
    if (slice.length > 0) requests.push(slice);
    return requests;
  }

  /**
   * Milliseconds until a request fits both windows (0 if it fits now).
   *
   * @param units - The request's items and estimated tokens.
   * @param nowMs - Current time.
   * @param interactive - Whether the request may use the reserve.
   * @returns The longer of the two waits.
   */
  waitMs(units: RequestUnits, nowMs: number, interactive: boolean): number {
    return Math.max(
      this.items?.waitMs(units.items, nowMs, interactive) ?? 0,
      this.tokens?.waitMs(units.tokens, nowMs, interactive) ?? 0,
    );
  }

  /**
   * Take a request's units from both windows (call when {@link waitMs} is 0).
   *
   * @param units - The request's items and estimated tokens.
   * @param nowMs - Current time.
   * @returns The grants, for {@link calibrate}.
   */
  take(units: RequestUnits, nowMs: number): RequestGrant {
    this.items?.take(units.items, nowMs);
    const tokens = this.tokens?.take(units.tokens, nowMs);
    return tokens ? { tokens } : {};
  }

  /**
   * Replace the token grants of one provider call by the tokens the
   * provider reported. The last token grant (the request that succeeded)
   * takes the count and earlier ones (attempts a transient failure ended)
   * none: a failed attempt's tokens, if the provider metered them, are not
   * counted. A grant taken before the token window was added has no token
   * grant and is skipped.
   *
   * @param grants - The grants the call took, in order.
   * @param actualTokens - The input tokens the provider reported.
   * @returns Whether budget was freed (the estimate was over the count).
   */
  calibrate(grants: RequestGrant[], actualTokens: number): boolean {
    const tokens = this.tokens;
    if (!tokens) return false;
    let actual = actualTokens;
    let freed = 0;
    for (const grant of [...grants].reverse()) {
      if (!grant.tokens) continue;
      freed += tokens.adjust(grant.tokens, actual);
      actual = 0;
    }
    return freed > 0;
  }
}
