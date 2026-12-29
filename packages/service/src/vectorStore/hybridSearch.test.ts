import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { hybridSearch } from './hybridSearch';

function makeMockClient(
  points: {
    id: string | number;
    score: number;
    payload: Record<string, unknown>;
  }[],
) {
  const queryFn = vi.fn().mockResolvedValue({ points });
  return {
    client: stub<Parameters<typeof hybridSearch>[0]>({ query: queryFn }),
    queryFn,
  };
}

describe('hybridSearch', () => {
  it(
    'merges existing filter into text filter',
    {
      meta: {
        harm: 'access',
        catches:
          "A hybrid search leaves the filter out of its text half, so one user sees another user's documents.",
      },
    },
    async () => {
      const { client, queryFn } = makeMockClient([]);
      const baseFilter = {
        must: [{ key: 'source', match: { value: 'docs' } }],
      };

      await hybridSearch(client, 'col', [1], 'q', 5, 0.5, baseFilter);

      const params = (
        queryFn.mock.calls[0] as [string, Record<string, unknown>]
      )[1];
      const prefetch = params.prefetch as Record<string, unknown>[];

      // First prefetch gets the base filter
      expect(prefetch[0]).toHaveProperty('filter', baseFilter);

      // Second prefetch merges base filter must conditions with text match
      const textFilter = prefetch[1].filter as { must: unknown[] };
      expect(textFilter.must).toHaveLength(2);
    },
  );
});
