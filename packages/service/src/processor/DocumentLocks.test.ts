import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  API_LOCK_WAIT_MS,
  DocumentLocks,
  DocumentLockTimeoutError,
} from './DocumentLocks';

const logger = pino({ level: 'silent' });

/** A promise with its resolver. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('DocumentLocks', () => {
  it(
    'gives up a bounded wait with DocumentLockTimeoutError, running nothing',
    {
      meta: {
        harm: 'outage',
        catches: 'A request on a document in use waits for ever.',
      },
    },
    async () => {
      vi.useFakeTimers();
      const locks = new DocumentLocks(logger);
      const gate = deferred();
      const holder = locks.run('a', 'process', () => gate.promise);
      const work = vi.fn(() => Promise.resolve());
      const waiter = locks
        .run('a', 'setMetadata', work, { lockWaitMs: API_LOCK_WAIT_MS })
        .catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(API_LOCK_WAIT_MS - 1);
      expect(work).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      const error = await waiter;
      expect(error).toBeInstanceOf(DocumentLockTimeoutError);
      expect(error).toMatchObject({
        key: 'a',
        operation: 'setMetadata',
        waitMs: 10_000,
      });
      expect(work).not.toHaveBeenCalled();
      gate.resolve();
      await holder;
      await vi.advanceTimersByTimeAsync(0);
      expect(locks.size).toBe(0);
    },
  );

  it(
    'runAll takes keys in sorted order, so crossing moves do not deadlock',
    {
      meta: {
        harm: 'outage',
        catches: 'Two files that swap names wait for each other for ever.',
      },
    },
    async () => {
      const locks = new DocumentLocks(logger);
      const order: string[] = [];
      const ab = locks.runAll(['b', 'a'], 'move', () => {
        order.push('b->a');
        return Promise.resolve();
      });
      const ba = locks.runAll(['a', 'b'], 'move', () => {
        order.push('a->b');
        return Promise.resolve();
      });
      await Promise.all([ab, ba]);
      expect(order).toEqual(['b->a', 'a->b']);
      expect(locks.size).toBe(0);
    },
  );
});
