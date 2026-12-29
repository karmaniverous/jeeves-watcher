import { describe, expect, it, vi } from 'vitest';

import { sourcePointId } from '../pointId';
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
  it.each(['full', 'rules'] as const)(
    'a source outage during %s records issues and deletes nothing',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A source that is down for a moment loses its documents from the index during a reindex.',
      },
    },
    async (scope) => {
      const f = fixture();
      await f.index(A, B);
      const before = structuredClone(
        f.store.points.get(sourcePointId(A, 0))?.payload,
      );
      f.responses[A] = {
        kind: 'error',
        code: 'source_unavailable',
        message: 'HTTP 500',
      };
      f.responses[B] = {
        kind: 'error',
        code: 'source_unavailable',
        message: 'HTTP 500',
      };

      const result = await executeReindex(f.deps, { scope: scope });

      expect(f.store.delete).not.toHaveBeenCalled();
      expect(f.store.setPayload).not.toHaveBeenCalled();
      expect(f.embed).not.toHaveBeenCalled();
      expect(f.store.points.get(sourcePointId(A, 0))?.payload).toEqual(before);
      expect(f.store.points.has(sourcePointId(B, 0))).toBe(true);
      expect(f.issues.get(A)).toEqual([
        expect.objectContaining({ type: 'source_unavailable' }),
      ]);
      expect(f.issues.get(B)).toBeDefined();
      expect(result.sources).toMatchObject({ failed: 2 });
      expect(result.errors).toBe(2);
    },
  );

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

  it.each(['full', 'rules', 'issues'] as const)(
    'without includeSources (config-triggered) %s stays file-only',
    {
      meta: {
        harm: 'money',
        catches:
          'Every config change retrieves and embeds all source documents again.',
      },
    },
    async (scope) => {
      const f = fixture();
      await f.index(A);
      f.issues.record(A, 'source_unavailable', 'HTTP 503');

      const result = await executeReindex(
        { ...f.deps, includeSources: false },
        { scope: scope },
      );

      expect(f.store.scrollPage).not.toHaveBeenCalled();
      expect(f.retrieve).not.toHaveBeenCalled();
      expect(result.sources).toBeUndefined();
      expect(result.plan?.byRoot).not.toHaveProperty('app');
    },
  );
});
