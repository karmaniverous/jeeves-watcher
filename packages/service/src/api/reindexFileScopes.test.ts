import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { listFilesFromGlobs, listFilesFromWatchRoots } from './fileScan';
import { runFileScope } from './reindexFileScopes';
import { collectPathFiles } from './reindexPathFiles';
import type { ExecuteReindexDeps } from './reindexTypes';

vi.mock('./fileScan', () => ({
  listFilesFromGlobs: vi.fn(),
  listFilesFromWatchRoots: vi.fn(),
}));
vi.mock('./reindexPathFiles', () => ({ collectPathFiles: vi.fn() }));

const processFile = vi.fn<(path: string) => Promise<void>>();
const processRulesUpdate = vi.fn<(path: string) => Promise<null>>();

const deps = stub<ExecuteReindexDeps>({
  config: stub({
    watch: { paths: ['/w/docs/**'], ignored: ['**/tmp/**'] },
    reindex: { concurrency: 2 },
  }),
  processor: stub({ processFile, processRulesUpdate }),
  logger: pino({ level: 'silent' }),
  issuesManager: {
    getAll: () => ({
      '/w/docs/a.md': [],
      'app://chat/1': [],
    }),
  },
});

beforeEach(() => {
  vi.mocked(listFilesFromGlobs)
    .mockReset()
    .mockResolvedValue(['/w/docs/all.md']);
  vi.mocked(listFilesFromWatchRoots)
    .mockReset()
    .mockResolvedValue(['/w/docs/r.md']);
  vi.mocked(collectPathFiles).mockReset().mockResolvedValue(['/w/docs/p.md']);
  processRulesUpdate.mockReset().mockResolvedValue(null);
  processFile.mockReset().mockResolvedValue(undefined);
});

describe('runFileScope', () => {
  it.each(['issues', 'path', 'full'] as const)(
    '%s: re-processes each file, collects failures and keeps going',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'One bad file ends a reindex, or its failure is not counted.',
      },
    },
    async (scope) => {
      processFile.mockImplementation((path) =>
        path === '/a.md'
          ? Promise.reject(new Error('boom'))
          : Promise.resolve(),
      );
      const onProcessed = vi.fn();
      const result = await runFileScope(
        deps,
        scope,
        ['/a.md', '/b.md', '/c.md'],
        onProcessed,
      );
      expect(result).toEqual({ filesProcessed: 2, failed: ['/a.md'] });
      expect(processFile).toHaveBeenCalledTimes(3);
      expect(processRulesUpdate).not.toHaveBeenCalled();
      expect(onProcessed).toHaveBeenCalledTimes(3);
    },
  );
});
