/**
 * @module embedding/rateLimitedProvider.tokens.test
 * RateLimitedEmbeddingProvider token budget and live limits (0.24.0 Design 11, D221, D223): estimated tokens hold requests, a batch is split by tokens, the provider's reported count replaces the estimate (summed over the requests a call sent; retries' grants zeroed), and updateLimits lowers or raises limits with the grants kept, logging a change only.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import { RateLimitedEmbeddingProvider } from './rateLimitedProvider';
import { makeInner, track } from './rateLimitedTestHelpers';

/** A text of `tokens` estimated tokens. */
const text = (tokens: number) => 'x'.repeat(tokens * 4);

describe('RateLimitedEmbeddingProvider token budget', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds a request until its estimated tokens fit the minute', async () => {
    const { inner, embed } = makeInner();
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 100, // background capacity 90
      maxBackoffMs: 60_000,
    });
    await limited.embed([text(40), text(40)]);
    const next = track(limited.embed([text(20)]));
    await vi.advanceTimersByTimeAsync(59_999);
    expect(next.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(next.done).toBe(true);
    expect(embed).toHaveBeenCalledTimes(2);
  });

  it('splits a batch so each request fits the token capacity', async () => {
    const { inner, embed } = makeInner();
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 100,
      maxBackoffMs: 60_000,
    });
    const call = track(limited.embed([text(40), text(40), text(40)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(embed).toHaveBeenCalledTimes(1);
    expect(embed.mock.calls[0][0]).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(call.done).toBe(true);
    expect(call.value).toHaveLength(3);
  });

  it('replaces the estimate by the tokens the provider reports', async () => {
    const { inner, embed } = makeInner();
    embed.mockImplementationOnce((texts, options) => {
      options?.onInputTokens?.(5);
      options?.onInputTokens?.(5);
      return Promise.resolve(texts.map(() => [0.1, 0.2]));
    });
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 100,
      maxBackoffMs: 60_000,
    });
    await limited.embed([text(80)]);
    // 10 tokens used, not 80: 80 more fit at once.
    const next = track(limited.embed([text(80)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done).toBe(true);
  });

  it('sums the counts the provider reports for each request it sent', async () => {
    const { inner, embed } = makeInner();
    embed.mockImplementationOnce((texts, options) => {
      options?.onInputTokens?.(45);
      options?.onInputTokens?.(45);
      return Promise.resolve(texts.map(() => [0.1, 0.2]));
    });
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 100, // background capacity 90
      maxBackoffMs: 60_000,
    });
    await limited.embed([text(10)]);
    // 90 tokens used: one more waits for the window.
    const next = track(limited.embed([text(1)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done).toBe(false);
  });

  it('wakes a waiting request when a reported count frees budget', async () => {
    const { inner, embed } = makeInner();
    let report: (tokens: number) => void = () => undefined;
    const reply = new Promise<void>((resolve) => {
      embed.mockImplementationOnce(async (texts, options) => {
        report = (tokens) => {
          options?.onInputTokens?.(tokens);
          resolve();
        };
        await reply;
        return texts.map(() => [0.1, 0.2]);
      });
    });
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 1_000, // background capacity 900
      maxBackoffMs: 60_000,
    });
    void limited.embed([text(900)]);
    await vi.advanceTimersByTimeAsync(0);
    const next = track(limited.embed([text(100)]));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(next.done).toBe(false);
    report(10);
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done).toBe(true);
  });

  it('counts a retried request once: the reported tokens replace both grants', async () => {
    const { inner, embed } = makeInner();
    embed.mockImplementationOnce(async (texts, options) => {
      await options?.beforeRetry?.();
      options?.onInputTokens?.(10);
      return texts.map(() => [0.1, 0.2]);
    });
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 100,
      maxBackoffMs: 60_000,
    });
    await limited.embed([text(40)]);
    const next = track(limited.embed([text(80)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done).toBe(true);
  });

  it('keeps the estimate when the provider reports nothing', async () => {
    const { inner } = makeInner();
    const limited = new RateLimitedEmbeddingProvider(inner, {
      tokensPerMinute: 100,
      maxBackoffMs: 60_000,
    });
    await limited.embed([text(80)]);
    const next = track(limited.embed([text(20)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(next.done).toBe(false);
  });
});

describe('RateLimitedEmbeddingProvider.updateLimits', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('lowers a limit with the grants kept, and raises it to free budget at once', async () => {
    const { inner } = makeInner();
    const logger = createMockLogger();
    const limited = new RateLimitedEmbeddingProvider(inner, {
      rateLimitPerMinute: 100,
      maxBackoffMs: 60_000,
      logger: logger as never,
    });
    await limited.embed(Array.from({ length: 50 }, () => 'a'));

    limited.updateLimits({ rateLimitPerMinute: 40, tokensPerMinute: 1_000 });
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      {
        old: { rateLimitPerMinute: 100, tokensPerMinute: undefined },
        new: { rateLimitPerMinute: 40, tokensPerMinute: 1_000 },
      },
      'Embedding limits updated',
    );
    const held = track(limited.embed(['b']));
    await vi.advanceTimersByTimeAsync(1_000);
    expect(held.done).toBe(false);

    limited.updateLimits({ rateLimitPerMinute: 100, tokensPerMinute: 1_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(held.done).toBe(true);
  });

  it('applies a change to the token limit alone', async () => {
    const { inner } = makeInner();
    const limited = new RateLimitedEmbeddingProvider(inner, {
      rateLimitPerMinute: 100,
      tokensPerMinute: 100,
      maxBackoffMs: 60_000,
    });
    await limited.embed([text(90)]);
    const held = track(limited.embed([text(10)]));
    await vi.advanceTimersByTimeAsync(0);
    expect(held.done).toBe(false);

    limited.updateLimits({ rateLimitPerMinute: 100, tokensPerMinute: 1_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(held.done).toBe(true);
  });

  it('logs nothing and changes nothing when the limits are the same', () => {
    const { inner } = makeInner();
    const logger = createMockLogger();
    const limited = new RateLimitedEmbeddingProvider(inner, {
      rateLimitPerMinute: 100,
      tokensPerMinute: 1_000,
      maxBackoffMs: 60_000,
      logger: logger as never,
    });
    limited.updateLimits({ rateLimitPerMinute: 100, tokensPerMinute: 1_000 });
    expect(logger.info).not.toHaveBeenCalled();
  });
});
