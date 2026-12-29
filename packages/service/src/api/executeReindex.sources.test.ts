import { describe, expect, it, vi } from 'vitest';

import { sourcePointId } from '../pointId';
import {
  doc,
  type Responses,
  RULE,
  sourceReindexFixture,
} from '../test/sourceReindexFixture';
import { executeReindex } from './executeReindex';

vi.mock('./fileScan', () => ({
  listFilesFromGlobs: vi.fn().mockResolvedValue(['src/a.md']),
  listFilesFromWatchRoots: vi.fn().mockResolvedValue([]),
}));

const A = 'app://chat/thread/a';
const B = 'app://chat/thread/b';
const C = 'kb://notes/c';

function fixture() {
  const responses: Responses = {
    [A]: doc('u1', 'alpha'),
    [B]: doc('u2', 'bravo'),
    [C]: doc('u3', 'charlie'),
  };
  const f = sourceReindexFixture(responses);
  // File processing is out of scope here.
  const processFile = vi
    .spyOn(f.processor, 'processFile')
    .mockResolvedValue(undefined);
  vi.spyOn(f.processor, 'processRulesUpdate').mockResolvedValue(null);
  return { ...f, responses, processFile };
}

describe('executeReindex: source documents', () => {
  it(
    'issues retries a never-indexed document with its recorded rule',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A document whose first notification failed is never tried again.',
      },
    },
    async () => {
      const f = fixture();
      const never = 'app://chat/thread/never-indexed';
      f.issues.record(never, 'source_unavailable', 'HTTP 503', { rule: RULE });
      f.responses[never] = doc('u9', 'recovered');

      const result = await executeReindex(f.deps, { scope: 'issues' });

      expect(f.retrieve.mock.calls.map(([ref]) => ref)).toEqual([never]);
      expect(
        f.store.points.get(sourcePointId(never, 0))?.payload,
      ).toMatchObject({
        source: never,
        source_rule: RULE,
      });
      expect(f.issues.get(never)).toBeUndefined();
      expect(result.sources).toMatchObject({ indexed: 1, failed: 0 });
    },
  );
});
