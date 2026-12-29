import type { DocumentResult } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import type { SourceProcess } from './SourceNotifyQueue';
import { SourceNotifyQueue } from './SourceNotifyQueue';

const RUN_MS = 100;

/**
 * Fake source + processor: each run reads the reference's current content
 * when it starts (the retrieval), finishes after {@link RUN_MS}, and records
 * what it indexed.
 */
function createFake(failRefs: string[] = []) {
  const content = new Map<string, string>();
  const indexed = new Map<string, string>();
  const calls: { ref: string; rule: string }[] = [];
  let active = 0;
  let maxActive = 0;
  const processor: SourceProcess = {
    process: (ref, rule) => {
      calls.push({ ref, rule });
      if (failRefs.includes(ref)) {
        return Promise.reject(new Error(`boom ${ref}`));
      }
      const seen = content.get(ref) ?? 'none';
      active += 1;
      maxActive = Math.max(maxActive, active);
      return new Promise<DocumentResult>((resolve) => {
        setTimeout(() => {
          active -= 1;
          indexed.set(ref, seen);
          resolve({
            source: ref,
            status: 'indexed',
            matched_rules: [`${rule}:${seen}`],
          });
        }, RUN_MS);
      });
    },
  };
  return { content, indexed, calls, processor, maxActive: () => maxActive };
}

describe('SourceNotifyQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    're-runs a reference notified while in flight exactly once, with the latest rule',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A change that arrives while a document is being indexed is lost.',
      },
    },
    async () => {
      const fake = createFake();
      const queue = new SourceNotifyQueue(fake.processor);
      queue.start();
      queue.enqueue('app://a', 'r1');
      expect(fake.calls).toHaveLength(1);
      queue.enqueue('app://a', 'r2');
      queue.enqueue('app://a', 'r3');
      queue.enqueue('app://a', 'r4');
      expect(fake.calls).toHaveLength(1);

      await vi.advanceTimersByTimeAsync(RUN_MS * 5);
      await queue.drain();
      expect(fake.calls).toEqual([
        { ref: 'app://a', rule: 'r1' },
        { ref: 'app://a', rule: 'r4' },
      ]);
    },
  );

  it(
    'isolates failures: a rejecting run yields a failed result and the queue keeps going',
    {
      meta: {
        harm: 'outage',
        catches: 'One failing document stops the queue.',
      },
    },
    async () => {
      const fake = createFake(['app://bad']);
      const error = vi.fn();
      const logger = stub<pino.Logger>({ error });
      const queue = new SourceNotifyQueue(fake.processor, {}, logger);
      queue.start();

      const bad = queue.processNow('app://bad', 'r');
      await expect(bad).resolves.toEqual({
        source: 'app://bad',
        status: 'failed',
        error: { code: 'extraction_error', message: 'boom app://bad' },
      });
      expect(error).toHaveBeenCalledOnce();

      queue.enqueue('app://bad', 'r');
      queue.enqueue('app://good', 'r');
      await vi.advanceTimersByTimeAsync(RUN_MS);
      await queue.drain();
      expect(fake.indexed.get('app://good')).toBe('none');
      expect(fake.calls.map((c) => c.ref)).toEqual([
        'app://bad',
        'app://bad',
        'app://good',
      ]);
    },
  );
});
