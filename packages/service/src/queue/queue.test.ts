import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { EventQueue, type ProcessFn } from './index';

describe('EventQueue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'debounce keeps the latest event for a path',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file that is deleted right after a change stays in the search.',
      },
    },
    async () => {
      const types: string[] = [];
      const fn: ProcessFn = (event) => {
        types.push(event.type);
      };

      const queue = new EventQueue({
        debounceMs: 100,
        concurrency: 5,
      });
      queue.start();

      queue.enqueue({ type: 'create', path: '/a.txt', priority: 'normal' }, fn);
      await vi.advanceTimersByTimeAsync(50);
      queue.enqueue({ type: 'modify', path: '/a.txt', priority: 'normal' }, fn);

      await vi.advanceTimersByTimeAsync(150);
      await queue.drain();

      expect(types).toEqual(['modify']);
    },
  );

  it(
    'works through more files than it takes at once',
    {
      meta: {
        harm: 'outage',
        catches: 'The queue stops after its first files.',
      },
    },
    async () => {
      const done: string[] = [];
      const fn: ProcessFn = (event) => {
        done.push(event.path);
      };
      const queue = new EventQueue({ debounceMs: 0, concurrency: 1 });
      for (const path of ['/a', '/b', '/c']) {
        queue.enqueue({ type: 'create', path, priority: 'normal' }, fn);
      }
      await vi.advanceTimersByTimeAsync(1);
      queue.start();

      await vi.advanceTimersByTimeAsync(1);

      expect(done).toEqual(['/a', '/b', '/c']);
    },
  );
});
