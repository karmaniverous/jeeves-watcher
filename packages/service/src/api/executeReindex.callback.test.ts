import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { makeDeps } from '../test/reindexDeps';
import { stub } from '../test/stub';
import { executeReindex, type ExecuteReindexDeps } from './executeReindex';

vi.mock('./fileScan', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  listFilesFromGlobs: vi.fn().mockResolvedValue([]),
}));

const CALLBACK_URL = 'http://127.0.0.1:9/cb';
const fetchMock =
  vi.fn<(url: string, init?: RequestInit) => Promise<unknown>>();

/** Deps whose config posts completions to {@link CALLBACK_URL}. */
function callbackDeps(overrides: Partial<ExecuteReindexDeps> = {}) {
  return makeDeps({
    config: stub<ExecuteReindexDeps['config']>({
      watch: { paths: ['src/**'], ignored: [] },
      reindex: stub({ callbackUrl: CALLBACK_URL }),
    }),
    issuesManager: { getAll: () => ({ 'a.txt': [], 'b.txt': [] }) },
    ...overrides,
  });
}

/** Parsed body of the n-th callback request. */
const body = (n: number) =>
  JSON.parse(fetchMock.mock.calls[n][1]?.body as string) as Record<
    string,
    unknown
  >;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('executeReindex completion callback', () => {
  it(
    'lists the failed files in the body errors',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The callback of a reindex does not name the files that failed.',
      },
    },
    async () => {
      fetchMock.mockResolvedValue({ ok: true, status: 200 });
      const { deps, mocks } = callbackDeps();
      mocks.processFile.mockImplementation((file: string) =>
        file === 'b.txt' ? Promise.reject(new Error('bad')) : Promise.resolve(),
      );
      const result = await executeReindex(deps, { scope: 'issues' });
      expect(result).toMatchObject({ filesProcessed: 1, errors: 1 });
      expect(body(0)).toMatchObject({ filesProcessed: 1, errors: ['b.txt'] });
    },
  );

  it(
    'a failing callback is tried three times and the run still resolves',
    {
      meta: {
        harm: 'outage',
        catches:
          'A callback address that is down stops the service or leaves the reindex running for good.',
      },
    },
    async () => {
      fetchMock.mockResolvedValue({ ok: false, status: 500 });
      const { deps } = callbackDeps();
      const run = executeReindex(deps, { scope: 'issues' });
      await vi.runAllTimersAsync();
      const result = await run;
      expect(result).toMatchObject({ filesProcessed: 2, errors: 0 });
      expect(fetchMock).toHaveBeenCalledTimes(3);
      for (const n of [0, 1, 2]) {
        expect(body(n)).toMatchObject({ scope: 'issues', errors: [] });
      }
    },
  );
});
