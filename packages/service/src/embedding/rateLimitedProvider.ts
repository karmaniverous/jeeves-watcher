/**
 * @module embedding/rateLimitedProvider
 * Shared limiter wrapping an EmbeddingProvider: at most `rateLimitPerMinute` items (texts) and `tokensPerMinute` input tokens in any 60 s, internal provider retries included; a 429 pauses callers (search still makes one attempt at a time through a pause a background call set; fail fast beyond the ceiling); bounded retries; limits change live. Sleeps via timers; no other I/O.
 *
 * Rate: every request takes one item per text and its estimated tokens
 * from sliding 60-second windows ({@link LimiterWindows}), because
 * providers meter quota per item (Gemini `batchEmbedContents` counts each
 * content) or per token (Bedrock). A token grant is replaced by the count
 * the provider reports (`EmbedOptions.onInputTokens`). A batch larger than
 * a request may take is split into requests that fit both windows.
 * Background requests leave a reserve of each window free for interactive
 * ones (EmbedOptions.interactive: search), so a reindex that keeps a window
 * full never starves search.
 *
 * 429 handling ({@link PauseState}): the pause is the provider's requested
 * delay (`Retry-After`, or Google's `RetryInfo.retryDelay`) or the
 * exponential backoff from `baseBackoffMs` (capped at `maxBackoffMs`),
 * whichever is longer, since Gemini answers a per-minute quota with
 * `retryDelay: "0s"`. A pause a background call set holds background calls;
 * an interactive call makes its attempt through it when no other
 * interactive call is making one. A pause an interactive call set holds
 * every caller. A requested delay over `maxBackoffMs` fails the call at
 * once (`EmbeddingUnavailableError` with `retryAfterMs`), and every call
 * until that pause has fully passed. The service passes
 * {@link embeddingPauseCeilingMs} as `maxBackoffMs`, so a per-minute
 * quota's delay (up to 65 s) is always waited for.
 *
 * A stored pause is capped at 5 minutes (B6, Design 8), then the next call
 * probes the provider, so a long `Retry-After` never needs a restart. A
 * success never lifts a pause: one that another call's 429 set while it was
 * in flight must still hold for every caller.
 */

import type pino from 'pino';

import {
  estimateTokens,
  type LimiterLimits,
  LimiterWindows,
  type RequestGrant,
} from './limiterWindows';
import { PauseState, type SlotHold } from './pauseState';
import {
  EmbeddingRateLimitError,
  EmbeddingUnavailableError,
} from './rateLimitError';
import type { EmbeddingProvider, EmbedOptions } from './types';

export { embeddingPauseCeilingMs, MAX_STORED_BACKOFF_MS } from './pauseState';

/**
 * Default provider attempts per call when the caller sets no budget: the
 * backoff between 7 attempts (1+2+4+8+16+32 s = 63 s) outlasts a
 * per-minute quota window.
 */
const DEFAULT_ATTEMPTS = 7;

/** Base pause after a 429 (doubles per attempt). */
const DEFAULT_BASE_BACKOFF_MS = 1000;

/** Options for {@link RateLimitedEmbeddingProvider}. */
export interface RateLimitedEmbeddingProviderOptions extends LimiterLimits {
  /**
   * Embeddings (items: texts) per minute; no 60 s span holds more, and a
   * batch larger than one request may take (less the interactive reserve,
   * unless interactive) is split. Unset or 0: no rate limit (429 pauses
   * still apply).
   */
  rateLimitPerMinute?: number;
  /**
   * Input tokens per minute, estimated before a call and calibrated from
   * the provider's count. Unset or 0: no token limit.
   */
  tokensPerMinute?: number;
  /**
   * Longest 429 pause waited for, in ms. A longer requested delay fails the
   * call fast with `EmbeddingUnavailableError`; computed backoff is capped.
   */
  maxBackoffMs: number;
  /** Default provider attempts per call. Default: 7. */
  attempts?: number;
  /** Base pause after a 429, in ms (doubles per attempt). Default: 1000. */
  baseBackoffMs?: number;
  /** Logger for pause warnings. */
  logger?: pino.Logger;
}

/**
 * An {@link EmbeddingProvider} decorator that draws every request from one
 * shared budget. Created once at startup and shared by the watch queue,
 * reindex and search, so all paths spend the same budget.
 */
export class RateLimitedEmbeddingProvider implements EmbeddingProvider {
  /** Dimensions of the wrapped provider. */
  readonly dimensions: number;

  private readonly inner: EmbeddingProvider;
  private readonly windows: LimiterWindows;
  private readonly pause: PauseState;
  private readonly attempts: number;
  private readonly logger: pino.Logger | undefined;

  /**
   * @param inner - The provider to rate-limit.
   * @param options - Limiter settings.
   */
  constructor(
    inner: EmbeddingProvider,
    options: RateLimitedEmbeddingProviderOptions,
  ) {
    this.inner = inner;
    this.dimensions = inner.dimensions;
    this.windows = new LimiterWindows(options);
    this.pause = new PauseState({
      maxBackoffMs: Math.max(0, options.maxBackoffMs),
      baseBackoffMs: options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS,
      logger: options.logger,
    });
    this.attempts = Math.max(1, options.attempts ?? DEFAULT_ATTEMPTS);
    this.logger = options.logger;
  }

  /**
   * End of the stored provider back-off (epoch ms), or `undefined` when
   * none is in force (`GET /status` `health.embedding.backoffUntil`).
   */
  get backoffUntilMs(): number | undefined {
    return this.pause.backoffUntilMs;
  }

  /**
   * Apply new per-minute limits live (D223): each window keeps the grants
   * of the last 60 s, so a lower limit holds new requests until usage falls
   * under it and a higher one frees budget at once. Logged when changed.
   *
   * @param limits - The new limits.
   */
  updateLimits(limits: LimiterLimits): void {
    const old = this.windows.limits;
    if (
      old.rateLimitPerMinute === limits.rateLimitPerMinute &&
      old.tokensPerMinute === limits.tokensPerMinute
    ) {
      return;
    }
    this.windows.update(limits);
    this.pause.wake();
    this.logger?.info(
      { old, new: this.windows.limits },
      'Embedding limits updated',
    );
  }

  /**
   * Embed texts, waiting for rate budget and retrying 429s within the
   * call's budget. A batch over what one request may take is sent as
   * several requests, in order; the budget covers them all.
   *
   * @param texts - Texts to embed.
   * @param options - Per-call attempt and wait budget.
   * @returns The embedding vectors, one per text, in order.
   * @throws EmbeddingUnavailableError when the budget is exhausted.
   */
  async embed(
    texts: string[],
    options: EmbedOptions = {},
  ): Promise<number[][]> {
    const attempts = Math.max(1, options.attempts ?? this.attempts);
    const deadlineMs =
      options.maxWaitMs === undefined
        ? undefined
        : Date.now() + options.maxWaitMs;
    const interactive = options.interactive ?? false;
    const passThrough = options.inputType
      ? { inputType: options.inputType }
      : {};
    const vectors: number[][] = [];
    for (const slice of this.windows.split(texts, interactive)) {
      vectors.push(
        ...(await this.embedRequest(slice, {
          attempts,
          deadlineMs,
          interactive,
          passThrough,
        })),
      );
    }
    return vectors;
  }

  /** One provider request (with its 429 retries) for texts that fit the windows. */
  private async embedRequest(
    texts: string[],
    call: {
      attempts: number;
      deadlineMs: number | undefined;
      interactive: boolean;
      passThrough: Pick<EmbedOptions, 'inputType'>;
    },
  ): Promise<number[][]> {
    const { attempts, interactive } = call;
    const units = { items: texts.length, tokens: estimateTokens(texts) };
    const hold: SlotHold | undefined = interactive
      ? { held: false }
      : undefined;
    let lastError: EmbeddingRateLimitError | undefined;
    try {
      for (let attempt = 1; ; attempt++) {
        // Each internal provider retry is a request too: it takes its
        // units and waits out any pause, like the first.
        const grants: RequestGrant[] = [];
        const acquire = async () => {
          grants.push(
            await this.acquire(units, call.deadlineMs, lastError, hold),
          );
        };
        await acquire();
        let reported: number | undefined;
        try {
          const vectors = await this.inner.embed(texts, {
            ...call.passThrough,
            beforeRetry: acquire,
            onInputTokens: (tokens) => {
              reported = (reported ?? 0) + tokens;
            },
          });
          // An over-estimate frees budget now: wake waiting callers to see it.
          if (
            reported !== undefined &&
            this.windows.calibrate(grants, reported)
          )
            this.pause.wake();
          return vectors;
        } catch (error) {
          if (!(error instanceof EmbeddingRateLimitError)) throw error;
          lastError = error;
          const givesUp = this.pause.record({
            error,
            attempt,
            attempts,
            interactive,
            deadlineMs: call.deadlineMs,
          });
          if (givesUp) {
            throw new EmbeddingUnavailableError(
              `Embedding provider still rate-limited after ${String(attempt)} attempts: ${error.message}`,
              {
                cause: error,
                retryAfterMs: this.pause.remainingMs(Date.now()),
              },
            );
          }
        }
      }
    } finally {
      if (hold) this.pause.release(hold);
    }
  }

  /**
   * Wait until the pause lets this caller through and the request fits the
   * windows (with the reserve when interactive), then take its units.
   * Fails fast when the wait would pass the deadline.
   */
  private async acquire(
    units: { items: number; tokens: number },
    deadlineMs: number | undefined,
    cause: EmbeddingRateLimitError | undefined,
    hold: SlotHold | undefined,
  ): Promise<RequestGrant> {
    const interactive = hold !== undefined;
    for (;;) {
      const now = Date.now();
      const pause = this.pause.waitMs(now, hold, cause);
      const windowMs = this.windows.waitMs(units, now, interactive);
      const waitMs = Math.max(pause.ms, windowMs);
      if (waitMs === 0) return this.windows.take(units, now);

      if (deadlineMs !== undefined && now + waitMs > deadlineMs) {
        // The slot can free before the pause ends: wait for it until the deadline.
        const slotBinds = pause.forSlot && now + windowMs <= deadlineMs;
        if (slotBinds && now < deadlineMs) {
          await this.pause.sleep(deadlineMs - now);
          continue;
        }
        throw new EmbeddingUnavailableError(
          slotBinds
            ? 'Another search held the embedding slot past the request budget'
            : `Embedding rate limit wait of ${String(waitMs)} ms exceeds the request budget`,
          { cause, retryAfterMs: slotBinds ? windowMs : waitMs },
        );
      }
      await this.pause.sleep(waitMs);
    }
  }
}
