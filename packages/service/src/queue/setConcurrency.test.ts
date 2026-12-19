/**
 * @module queue/setConcurrency.test
 * setConcurrency on the file event queue and the source notify queue (0.24.0 D223): raising it starts more work at once; lowering it lets in-flight work finish and starts no more until under the new value; values under 1 count as 1.
 */

import { describe, expect, it } from 'vitest';

import { EventQueue } from './index';
import { SourceNotifyQueue } from './SourceNotifyQueue';

/** Work that runs until released, counting how many run at once. */
function gate() {
  const releases: (() => void)[] = [];
  let active = 0;
  const run = () =>
    new Promise<void>((resolve) => {
      active += 1;
      releases.push(() => {
        active -= 1;
        resolve();
      });
    });
  const releaseAll = () => {
    releases.splice(0).forEach((release) => {
      release();
    });
  };
  return { run, releaseAll, active: () => active };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Both queues behind one interface: add `n` items, set the concurrency. */
const queues = {
  file: (run: () => Promise<void>) => {
    const queue = new EventQueue({ debounceMs: 0, concurrency: 2 });
    queue.start();
    return {
      add: (n: number) => {
        for (let i = 0; i < n; i++) {
          queue.enqueue(
            { type: 'modify', path: `/f${String(i)}`, priority: 'normal' },
            run,
          );
        }
      },
      set: (n: number) => {
        queue.setConcurrency(n);
      },
    };
  },
  source: (run: () => Promise<void>) => {
    const queue = new SourceNotifyQueue(
      {
        process: async (ref) => {
          await run();
          return { source: ref, status: 'indexed' };
        },
      },
      { concurrency: 2 },
    );
    queue.start();
    return {
      add: (n: number) => {
        for (let i = 0; i < n; i++) queue.enqueue(`crm://${String(i)}`, 'r');
      },
      set: (n: number) => {
        queue.setConcurrency(n);
      },
    };
  },
};

describe.each(Object.entries(queues))('%s queue setConcurrency', (_, make) => {
  it('raising it starts more work at once', async () => {
    const work = gate();
    const queue = make(work.run);
    queue.add(6);
    await tick();
    expect(work.active()).toBe(2);
    queue.set(5);
    await tick();
    expect(work.active()).toBe(5);
    work.releaseAll();
  });

  it('lowering it lets in-flight work finish and starts no more until under it', async () => {
    const work = gate();
    const queue = make(work.run);
    queue.add(4);
    await tick();
    expect(work.active()).toBe(2);
    queue.set(0.5);
    await tick();
    expect(work.active()).toBe(2);
    work.releaseAll();
    await tick();
    await tick();
    expect(work.active()).toBe(1);
    work.releaseAll();
  });
});
