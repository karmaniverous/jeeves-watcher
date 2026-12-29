import { describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { stub } from '../test/stub';
import { JeevesWatcher } from './index';

const resolved = () => vi.fn().mockResolvedValue(undefined);

describe('JeevesWatcher.stop', () => {
  it(
    'stops producers and queues before closing the enrichment store, in order',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Work still running at shutdown writes to a closed store and is lost.',
      },
    },
    async () => {
      const steps = {
        configWatcherStop: resolved(),
        serverClose: resolved(),
        watcherStop: resolved(),
        queueDrain: resolved(),
        queueStop: resolved(),
        sourceQueueDrain: resolved(),
        sourceQueueStop: resolved(),
        storeClose: vi.fn(),
      };
      const logger = {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        debug: vi.fn(),
        child: vi.fn().mockReturnThis(),
      };
      const config = stub<JeevesWatcherConfig>({
        watch: { paths: ['**/*.md'], ignored: [] },
        embedding: { provider: 'mock', model: 'test' },
        vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
      });
      const watcher = new JeevesWatcher(
        config,
        undefined,
        stub({ name: 'watcher' }),
        { createLogger: () => Promise.resolve(stub(logger)) },
      );

      // Inject the state of a started watcher.
      Object.assign(watcher, {
        configWatcher: { stop: steps.configWatcherStop },
        server: { close: steps.serverClose },
        watcher: { stop: steps.watcherStop },
        queue: {
          beginShutdown: vi.fn(),
          drain: steps.queueDrain,
          stop: steps.queueStop,
        },
        sourceQueue: {
          drain: steps.sourceQueueDrain,
          stop: steps.sourceQueueStop,
        },
        stores: { enrichmentStore: { close: steps.storeClose } },
        logger: logger,
      });

      await watcher.stop();

      const calls = Object.entries(steps).map(
        ([name, fn]) => [name, fn.mock.invocationCallOrder] as const,
      );
      // Each step ran exactly once...
      expect(Object.fromEntries(calls.map(([n, c]) => [n, c.length]))).toEqual(
        Object.fromEntries(Object.keys(steps).map((n) => [n, 1])),
      );
      // ...and in the declared order.
      const byCall = [...calls]
        .sort((a, b) => (a[1][0] ?? 0) - (b[1][0] ?? 0))
        .map(([n]) => n);
      expect(byCall).toEqual(Object.keys(steps));
    },
  );
});
