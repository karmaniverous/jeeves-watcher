import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { computePrunePlan } from './prunePlan';
import { reportReindexCompletion } from './reindexCallback';
import { executePrune } from './reindexPrune';
import type { ExecuteReindexDeps } from './reindexTypes';

vi.mock('./prunePlan', () => ({ computePrunePlan: vi.fn() }));
vi.mock('./reindexCallback', () => ({
  reportReindexCompletion: vi.fn().mockResolvedValue(undefined),
}));

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${String(i)}`);

/** Deps with recording queue, tracker and vector store. */
function makeDeps() {
  const order: string[] = [];
  const queue = {
    pause: vi.fn(() => order.push('pause')),
    resume: vi.fn(() => order.push('resume')),
    waitForIdleWorkers: vi.fn(() => Promise.resolve()),
  };
  const vectorStore = { delete: vi.fn(() => Promise.resolve()) };
  const reindexTracker = { start: vi.fn(), complete: vi.fn() };
  const deps = stub<ExecuteReindexDeps>({
    config: stub({}),
    processor: stub({}),
    logger: pino({ level: 'silent' }),
    queue,
    vectorStore: stub(vectorStore),
    reindexTracker: stub(reindexTracker),
  });
  return { deps, queue, vectorStore, reindexTracker, order };
}

/** Plan result with `n` orphans. */
function plan(n: number, incomplete = false) {
  return {
    plan: { total: 10, toProcess: 0, toDelete: n, byRoot: {}, incomplete },
    orphanedIds: ids(n),
  };
}

beforeEach(() => {
  vi.mocked(computePrunePlan).mockReset();
  vi.mocked(reportReindexCompletion).mockClear();
});

describe('executePrune', () => {
  it(
    'dry run: plans with the queue paused, deletes nothing',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A dry run of a prune deletes from the index.',
      },
    },
    async () => {
      const { deps, vectorStore, order } = makeDeps();
      vi.mocked(computePrunePlan).mockResolvedValue(plan(3));
      const result = await executePrune(deps, true);
      expect(result.plan?.toDelete).toBe(3);
      expect(vectorStore.delete).not.toHaveBeenCalled();
      expect(order).toEqual(['pause', 'resume']);
    },
  );

  it(
    'fails the run when a delete fails, and resumes the queue',
    {
      meta: {
        harm: 'outage',
        catches:
          'A prune that fails leaves the queue paused, so no document is indexed any more.',
      },
    },
    async () => {
      const { deps, vectorStore, queue } = makeDeps();
      vi.mocked(computePrunePlan).mockResolvedValue(plan(2));
      vectorStore.delete.mockRejectedValueOnce(new Error('qdrant down'));
      const result = await executePrune(deps, false);
      expect(result.errors).toBe(1);
      expect(reportReindexCompletion).toHaveBeenCalledWith(
        deps.config,
        expect.objectContaining({ errors: ['qdrant down'] }),
        deps.logger,
      );
      expect(queue.resume).toHaveBeenCalledTimes(1);
    },
  );
});
