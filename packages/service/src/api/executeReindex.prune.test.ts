import { access } from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeDeps } from '../test/reindexDeps';
import { executeReindex, type ExecuteReindexDeps } from './executeReindex';

vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<object>();
  return {
    ...original,
    access: vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('ENOENT'), { code: 'ENOENT' }),
      ),
  };
});

// Intercept listFilesFromGlobs and listFilesFromWatchRoots.
vi.mock('./fileScan', async (importOriginal) => {
  const original = await importOriginal<object>();
  return {
    ...original,
    listFilesFromGlobs: vi.fn().mockResolvedValue([]),
    listFilesFromWatchRoots: vi.fn().mockResolvedValue([]),
  };
});

import { stub } from '../test/stub';
import { listFilesFromGlobs } from './fileScan';

const listFilesFromGlobsMock = vi.mocked(listFilesFromGlobs);
const accessMock = vi.mocked(access);

/** Deps over a vector store with the given scroll and delete mocks. */
function pruneDeps(
  scrollPage: ReturnType<typeof vi.fn>,
  del: ReturnType<typeof vi.fn> = vi.fn().mockResolvedValue(undefined),
) {
  return makeDeps({
    vectorStore: stub<ExecuteReindexDeps['vectorStore']>({
      scrollPage: stub(scrollPage),
      delete: stub(del),
    }),
  }).deps;
}

/** Run a reindex to completion, flushing retry back-off timers. */
async function run(
  deps: ExecuteReindexDeps,
  dryRun: boolean,
): ReturnType<typeof executeReindex> {
  const pending = executeReindex(deps, { scope: 'prune', dryRun });
  await vi.runAllTimersAsync();
  return pending;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('executeReindex prune (live)', () => {
  it(
    'deletes exactly the orphaned ids and keeps a watched file on disk',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A prune deletes files that still exist from the index.',
      },
    },
    async () => {
      listFilesFromGlobsMock.mockResolvedValueOnce(['src/a.ts']);
      accessMock.mockResolvedValueOnce(undefined);
      const deleteFn = vi.fn().mockResolvedValue(undefined);
      const scrollPageFn = vi.fn().mockResolvedValueOnce({
        points: [
          { id: 'p1', payload: { file_path: 'src/a.ts' } },
          { id: 'p2', payload: { file_path: 'outside/b.ts' } },
        ],
        nextCursor: undefined,
      });

      const result = await run(pruneDeps(scrollPageFn, deleteFn), false);

      expect(result.errors).toBe(0);
      expect(result.plan).toMatchObject({ total: 2, toDelete: 1 });
      expect(deleteFn.mock.calls).toEqual([[['p2']]]);
    },
  );
});
