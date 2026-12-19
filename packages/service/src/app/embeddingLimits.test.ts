/**
 * @module app/embeddingLimits.test
 * The embedding's live keys (0.24.0 D223): the start settings leave them out, a refused reload keeps them from the reloaded section (set or unset), and applying a reload sends the per-minute limits to the limiter and a changed concurrency (default resolved) to both queues, logged.
 */

import { EMBEDDING_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { EmbeddingConfig } from '../config/types';
import {
  applyEmbeddingLimits,
  withLiveKeys,
  withoutLiveKeys,
} from './embeddingLimits';

const RUNNING = {
  provider: 'gemini',
  model: 'm',
  alertUrl: 'http://old',
  rateLimitPerMinute: 100,
  concurrency: 2,
} as EmbeddingConfig;

describe('withoutLiveKeys', () => {
  it('leaves out alertUrl, the per-minute limits and concurrency', () => {
    expect(withoutLiveKeys({ ...RUNNING, tokensPerMinute: 5 })).toEqual({
      provider: 'gemini',
      model: 'm',
    });
  });
});

describe('withLiveKeys', () => {
  it('takes the reloaded live keys, unsetting those the reload unset', () => {
    const reloaded = {
      provider: 'bedrock',
      model: 'other',
      tokensPerMinute: 250_000,
      concurrency: 8,
    } as EmbeddingConfig;
    expect(withLiveKeys(RUNNING, reloaded)).toEqual({
      provider: 'gemini',
      model: 'm',
      tokensPerMinute: 250_000,
      concurrency: 8,
    });
  });
});

describe('applyEmbeddingLimits', () => {
  function targets() {
    const updateLimits = vi.fn();
    const queues = [{ setConcurrency: vi.fn() }, { setConcurrency: vi.fn() }];
    const info = vi.fn();
    return {
      updateLimits,
      queues,
      info,
      run: (reloaded: Partial<EmbeddingConfig>, running = RUNNING) => {
        applyEmbeddingLimits(
          running,
          { ...running, ...reloaded },
          { limiter: { updateLimits }, queues: [...queues, undefined] },
          { info } as unknown as pino.Logger,
        );
      },
    };
  }

  it('sends the limits to the limiter and a changed concurrency to both queues', () => {
    const t = targets();
    t.run({ rateLimitPerMinute: 50, tokensPerMinute: 1_000, concurrency: 8 });
    expect(t.updateLimits).toHaveBeenCalledExactlyOnceWith({
      rateLimitPerMinute: 50,
      tokensPerMinute: 1_000,
    });
    for (const queue of t.queues) {
      expect(queue.setConcurrency).toHaveBeenCalledExactlyOnceWith(8);
    }
    expect(t.info).toHaveBeenCalledExactlyOnceWith(
      { concurrency: { old: 2, new: 8 } },
      'Embedding limits updated',
    );
  });

  it('leaves the queues alone when concurrency is unchanged, default included', () => {
    const t = targets();
    t.run({ rateLimitPerMinute: 50 });
    const unset = { ...RUNNING, concurrency: undefined } as EmbeddingConfig;
    t.run({}, unset);
    for (const queue of t.queues) {
      expect(queue.setConcurrency).not.toHaveBeenCalled();
    }
    expect(t.info).not.toHaveBeenCalled();
    expect(t.updateLimits).toHaveBeenCalledTimes(2);
  });

  it('resolves an unset concurrency to the default', () => {
    const t = targets();
    t.run({ concurrency: undefined });
    expect(t.queues[0].setConcurrency).toHaveBeenCalledWith(
      EMBEDDING_DEFAULTS.concurrency,
    );
    expect(t.info).toHaveBeenCalledWith(
      { concurrency: { old: 2, new: EMBEDDING_DEFAULTS.concurrency } },
      'Embedding limits updated',
    );
  });

  it('works without a limiter', () => {
    const queue = { setConcurrency: vi.fn() };
    applyEmbeddingLimits(
      RUNNING,
      { ...RUNNING, concurrency: 3 },
      { queues: [queue] },
      { info: vi.fn() } as unknown as pino.Logger,
    );
    expect(queue.setConcurrency).toHaveBeenCalledWith(3);
  });
});
