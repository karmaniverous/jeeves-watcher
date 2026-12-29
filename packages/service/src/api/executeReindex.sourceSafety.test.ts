import { describe, expect, it, vi } from 'vitest';

import {
  doc,
  type Responses,
  sourceReindexFixture,
} from '../test/sourceReindexFixture';
import { executeReindex } from './executeReindex';

vi.mock('./fileScan', () => ({
  listFilesFromGlobs: vi.fn().mockResolvedValue([]),
  listFilesFromWatchRoots: vi.fn().mockResolvedValue([]),
}));

const A = 'app://chat/thread/a';
const B = 'app://chat/thread/b';

function fixture() {
  const responses: Responses = {
    [A]: doc('u1', 'alpha'),
    [B]: doc('u2', 'bravo'),
  };
  return { ...sourceReindexFixture(responses), responses };
}

describe('executeReindex: source safety', () => {
  it(
    'a discovery failure fails the run without rejecting or deleting',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A reindex that could not list the documents is reported as complete.',
      },
    },
    async () => {
      const f = fixture();
      await f.index(A);
      f.store.scrollPage.mockRejectedValueOnce(new Error('qdrant down'));

      const result = await executeReindex(f.deps, { scope: 'full' });

      expect(result.errors).toBe(1);
      expect(f.retrieve).not.toHaveBeenCalled();
      expect(f.store.delete).not.toHaveBeenCalled();
    },
  );

  it(
    'without includeSources a full reindex stays file-only',
    {
      meta: {
        harm: 'money',
        catches:
          'A reindex that should cover files only retrieves and embeds all source documents again.',
      },
    },
    async () => {
      const f = fixture();
      await f.index(A);
      f.issues.record(A, 'source_unavailable', 'HTTP 503');

      const result = await executeReindex(
        { ...f.deps, includeSources: false },
        { scope: 'full' },
      );

      expect(f.store.scrollPage).not.toHaveBeenCalled();
      expect(f.retrieve).not.toHaveBeenCalled();
      expect(result.sources).toBeUndefined();
      expect(result.plan?.byRoot).not.toHaveProperty('app');
    },
  );
});
