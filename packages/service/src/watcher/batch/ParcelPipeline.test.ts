import { afterEach, describe, expect, it, vi } from 'vitest';

import { ev, ROOT, setup } from '../../test/parcelPipelineHarness';
import type { PathState } from './classifyBatch';
import { ROOT_SETTLE_MS } from './ParcelPipeline';

describe('ParcelPipeline', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'waits the settle time before removals, and drops them when the root went with its contents (D109)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A drive that goes away has its files deleted from the index before the service notices.',
      },
    },
    async () => {
      vi.useFakeTimers();
      const disk: Record<string, PathState> = {};
      const { pipeline, calls, inventory } = setup(disk, {
        rootSettleMs: ROOT_SETTLE_MS,
      });
      inventory.set('/r/a.md', { size: 1, mtimeMs: 1 });
      inventory.set('/r/b.md', { size: 1, mtimeMs: 1 });
      // The root is still there when the batch is classified...
      pipeline.push(ROOT, [ev('delete', '/r/a.md')]);
      await vi.advanceTimersByTimeAsync(ROOT_SETTLE_MS - 1);
      expect(calls).toEqual([]);
      // ...and gone by the end of the settle wait.
      disk[ROOT] = 'absent';
      await vi.advanceTimersByTimeAsync(1);
      await pipeline.fifo.idle();
      expect(calls).toEqual([]);
      // A root still there after the wait: the removal applies.
      disk[ROOT] = 'dir';
      pipeline.push(ROOT, [ev('delete', '/r/b.md')]);
      await vi.advanceTimersByTimeAsync(ROOT_SETTLE_MS);
      await pipeline.fifo.idle();
      expect(calls).toEqual(['drop /r/b.md', 'unlink /r/b.md']);
    },
  );
});
