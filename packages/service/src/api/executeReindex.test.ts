import { afterEach, describe, expect, it, vi } from 'vitest';

import { makeDeps } from '../test/reindexDeps';
import { executeReindex } from './executeReindex';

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

// Mock fileScan module to intercept listFilesFromGlobs and listFilesFromWatchRoots
vi.mock('./fileScan', async (importOriginal) => {
  const original = await importOriginal<object>();
  return {
    ...original,
    listFilesFromGlobs: vi.fn().mockResolvedValue([]),
    listFilesFromWatchRoots: vi.fn().mockResolvedValue([]),
  };
});

const ISSUE = [
  { type: 'extraction_error' as const, message: 'x', timestamp: 0 },
];

afterEach(() => {
  vi.useRealTimers();
});

describe('executeReindex', () => {
  describe('dryRun', () => {
    it(
      'issues scope: returns plan without processing',
      {
        meta: {
          harm: 'unwanted-run',
          catches: 'A dry run processes the files.',
        },
      },
      async () => {
        const { deps, mocks } = makeDeps({
          issuesManager: {
            getAll: () => ({
              'src/a.txt': ISSUE,
              'src/b.txt': ISSUE,
            }),
          },
        });
        const result = await executeReindex(deps, {
          scope: 'issues',
          dryRun: true,
        });
        expect(result).toEqual({
          filesProcessed: 0,
          durationMs: 0,
          errors: 0,
          plan: { total: 2, toProcess: 2, toDelete: 0, byRoot: { src: 2 } },
        });
        expect(mocks.processFile).not.toHaveBeenCalled();
      },
    );
  });
});
