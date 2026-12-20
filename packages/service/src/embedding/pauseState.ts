/**
 * @module embedding/pauseState
 * The embedding limiter's 429 pause: how long it lasts, who set it (a background call or an interactive one), the fail-fast pause beyond the ceiling, and the single interactive slot that lets search through a pause a background call set. Sleeps via timers; no other I/O.
 */

import type pino from 'pino';

import { normalizeError } from '../util/normalizeError';
import { computeDelayMs } from '../util/retry';
import { sleep } from '../util/sleep';
import {
  type EmbeddingRateLimitError,
  EmbeddingUnavailableError,
} from './rateLimitError';

/** Longest stored provider pause; the first call after it is the probe. */
export const MAX_STORED_BACKOFF_MS = 5 * 60_000;

/** A call's hold on the interactive slot. */
export interface SlotHold {
  /** Whether this call holds the slot. */
  held: boolean;
}

/** Settings of {@link PauseState}. */
export interface PauseStateOptions {
  /** Longest 429 pause waited for, in ms; a longer one fails fast. */
  maxBackoffMs: number;
  /** Base pause after a 429, in ms (doubles per attempt). */
  baseBackoffMs: number;
  /** Logger for pause warnings. */
  logger?: pino.Logger;
}

/** The 429 a call got, for {@link PauseState.record}. */
export interface PauseCause {
  /** The 429. */
  error: EmbeddingRateLimitError;
  /** The attempt that failed (1-based). */
  attempt: number;
  /** The attempt budget. */
  attempts: number;
  /** Whether an interactive call (search) got it. */
  interactive: boolean;
  /** The call's deadline (epoch ms), if it has a wait budget. */
  deadlineMs?: number;
}

/** Shortest 429 pause ceiling: a per-minute quota's delay is always waited for. */
const MIN_PAUSE_CEILING_MS = 65_000;

/**
 * The longest 429 pause the service waits for: the root `maxBackoffMs`,
 * but never under {@link MIN_PAUSE_CEILING_MS}. Longer delays (a daily
 * quota) fail fast.
 *
 * @param maxBackoffMs - The configured root `maxBackoffMs`.
 * @returns The ceiling in ms.
 */
export function embeddingPauseCeilingMs(maxBackoffMs: number): number {
  return Math.max(maxBackoffMs, MIN_PAUSE_CEILING_MS);
}

/** How long a caller waits for the pause, and whether it waits for the slot. */
export interface PauseWait {
  /** The wait in ms (0: go now). */
  ms: number;
  /** The caller waits for another search's slot: the wait may end early. */
  forSlot: boolean;
}

/**
 * The pause after a 429. A pause a background call set holds background
 * calls; an interactive call goes through it when it can take the single
 * interactive slot (one search attempt in flight at a time). A pause an
 * interactive call set holds every caller. A pause over `maxBackoffMs`
 * fails every caller until it has passed.
 */
export class PauseState {
  private readonly options: PauseStateOptions;
  private backgroundUntilMs = 0;
  private interactiveUntilMs = 0;
  /** End of the latest pause over `maxBackoffMs`: every caller fails fast until then. */
  private failFastUntilMs = 0;
  private slotHeld = false;
  private wakeUp = new AbortController();

  /**
   * @param options - Ceiling, base back-off and logger.
   */
  constructor(options: PauseStateOptions) {
    this.options = options;
  }

  /** End of the stored pause (epoch ms), or `undefined` when none is in force. */
  get backoffUntilMs(): number | undefined {
    const until = Math.max(
      this.backgroundUntilMs,
      this.interactiveUntilMs,
      this.failFastUntilMs,
    );
    return until > Date.now() ? until : undefined;
  }

  /**
   * Milliseconds until the pause ends for every caller (0 when not paused).
   *
   * @param nowMs - Current time.
   * @returns The remaining pause.
   */
  remainingMs(nowMs: number): number {
    return Math.max(
      0,
      this.backgroundUntilMs - nowMs,
      this.interactiveUntilMs - nowMs,
    );
  }

  /**
   * Pause after a 429: the requested delay or the exponential back-off
   * (capped at `maxBackoffMs`; jittered for an interactive call),
   * whichever is longer. The call gives up when its attempts are spent or
   * its next attempt would start past its deadline (D224). A pause an
   * interactive call sets holds every caller, unless the call gives up:
   * then it holds background calls only, so the next search still tries.
   * The rule looks at the pause only: a rate-window wait that would push
   * the next attempt past the deadline ends the call at once in the
   * limiter's acquire, leaving an interactive pause (ending by the
   * deadline) that holds every caller.
   *
   * @param cause - The 429 and the call that got it.
   * @returns Whether the call gives up.
   * @throws EmbeddingUnavailableError when the requested delay exceeds `maxBackoffMs`.
   */
  record(cause: PauseCause): boolean {
    const { error, attempt, attempts, deadlineMs } = cause;
    const { maxBackoffMs, baseBackoffMs } = this.options;
    const { retryAfterMs } = error;
    const backoffMs = computeDelayMs(attempt, baseBackoffMs, maxBackoffMs);
    const pauseMs = Math.max(
      retryAfterMs ?? 0,
      cause.interactive
        ? Math.round(backoffMs * (0.5 + Math.random() / 2))
        : backoffMs,
    );
    const now = Date.now();
    const until = now + Math.min(pauseMs, MAX_STORED_BACKOFF_MS);
    const givesUp =
      attempt >= attempts || (deadlineMs !== undefined && until > deadlineMs);
    const interactive = cause.interactive && !givesUp;
    if (interactive) {
      this.interactiveUntilMs = Math.max(this.interactiveUntilMs, until);
    } else {
      this.backgroundUntilMs = Math.max(this.backgroundUntilMs, until);
    }
    if (pauseMs > maxBackoffMs) {
      this.failFastUntilMs = Math.max(this.failFastUntilMs, until);
    }
    this.options.logger?.warn(
      {
        attempt,
        attempts,
        pauseMs,
        retryAfterMs,
        setBy: cause.interactive ? 'interactive' : 'background',
        givesUp,
        err: normalizeError(error),
      },
      interactive
        ? 'Embedding provider rate-limited a search; pausing all embedding requests'
        : 'Embedding provider rate-limited; pausing background embedding requests (search still makes one attempt at a time)',
    );
    if (pauseMs > maxBackoffMs) {
      throw this.tooLong(pauseMs, error, until - now);
    }
    return givesUp;
  }

  /**
   * How long a caller must wait before its request, taking the interactive
   * slot when that lets it through a background pause.
   *
   * @param nowMs - Current time.
   * @param hold - The caller's slot hold, or undefined for a background call.
   * @param cause - The caller's last 429, for the fail-fast error.
   * @returns The wait (0 ms: go now); `forSlot` when another search holds
   * the slot, which can free (and {@link wake} the caller) before `ms`.
   * @throws EmbeddingUnavailableError during a pause over `maxBackoffMs`.
   */
  waitMs(
    nowMs: number,
    hold: SlotHold | undefined,
    cause: EmbeddingRateLimitError | undefined,
  ): PauseWait {
    const remaining = this.remainingMs(nowMs);
    if (remaining > this.options.maxBackoffMs || nowMs < this.failFastUntilMs) {
      throw this.tooLong(remaining, cause);
    }
    if (!hold) return { ms: remaining, forSlot: false };
    const interactiveMs = Math.max(0, this.interactiveUntilMs - nowMs);
    if (interactiveMs > 0 || remaining === 0 || hold.held) {
      return { ms: interactiveMs, forSlot: false };
    }
    if (this.slotHeld) return { ms: remaining, forSlot: true };
    this.slotHeld = true;
    hold.held = true;
    return { ms: 0, forSlot: false };
  }

  /**
   * Sleep `ms`, or until {@link wake}: the caller then checks again.
   *
   * @param ms - The wait.
   */
  async sleep(ms: number): Promise<void> {
    await sleep(ms, this.wakeUp.signal).catch(() => undefined);
  }

  /** Wake every sleeping caller (the slot freed, or the limits changed). */
  wake(): void {
    this.wakeUp.abort();
    this.wakeUp = new AbortController();
  }

  /**
   * Release the slot if `hold` has it, waking interactive callers waiting.
   *
   * @param hold - The caller's slot hold.
   */
  release(hold: SlotHold): void {
    if (!hold.held) return;
    hold.held = false;
    this.slotHeld = false;
    this.wake();
  }

  /**
   * The fail-fast error for a pause requested longer than `maxBackoffMs`;
   * `retryAfterMs` is when the next call probes, default `waitMs`.
   */
  private tooLong(
    waitMs: number,
    cause: EmbeddingRateLimitError | undefined,
    retryAfterMs = waitMs,
  ): EmbeddingUnavailableError {
    return new EmbeddingUnavailableError(
      `Embedding provider asked to wait ${String(waitMs)} ms, more than maxBackoffMs (${String(this.options.maxBackoffMs)} ms)`,
      { cause, retryAfterMs },
    );
  }
}
