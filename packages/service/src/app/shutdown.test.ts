import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { shutdownComponents } from './shutdown';

function components(sourceStop: () => Promise<void>) {
  const order: string[] = [];
  const log = (step: string) => () => {
    order.push(step);
    return Promise.resolve();
  };
  const store = { close: vi.fn(() => order.push('store close')) };
  return {
    order,
    store,
    parts: {
      server: { close: log('server close') },
      producers: [{ stop: log('watcher stop') }, undefined],
      queue: {
        beginShutdown: () => {
          order.push('queue shutting down');
        },
        drain: log('queue drain'),
        stop: log('queue stop'),
      },
      sourceQueue: {
        drain: log('source drain'),
        stop: () => {
          order.push('source stop');
          return sourceStop();
        },
      },
      valuesManager: {
        stopAutoFlush: vi.fn(),
        flush: vi.fn(() => order.push('values flush')),
      },
      stores: [store, undefined],
    },
  };
}

describe('shutdownComponents', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'leaves stores open while an abandoned run is still in flight',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A run still going at shutdown loses the metadata it was about to save.',
      },
    },
    async () => {
      const { order, store, parts } = components(
        () => new Promise<void>(() => undefined),
      );
      const warn = vi.fn();
      const done = shutdownComponents(
        parts,
        1000,
        stub<Parameters<typeof shutdownComponents>[2]>({
          warn,
        }),
      );
      await vi.advanceTimersByTimeAsync(1000);
      await done;
      expect(store.close).not.toHaveBeenCalled();
      expect(order.at(-1)).toBe('values flush');
      expect(warn).toHaveBeenCalledWith(
        'Runs still in flight after shutdown timeout; stores left open',
      );
    },
  );
});
