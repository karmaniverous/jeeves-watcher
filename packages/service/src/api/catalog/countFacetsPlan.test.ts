import { describe, expect, it } from 'vitest';

import { countFilter } from './countFacetsPlan';

describe('countFilter', () => {
  it(
    "nests the caller's filter (a top-level should keeps its meaning) and the rule scope",
    {
      meta: {
        harm: 'access',
        catches:
          "The rules in a count request open the caller's own filter, so values of other users' documents are counted and listed.",
      },
    },
    () => {
      const filter = {
        should: [
          { key: 'a', match: { value: 1 } },
          { key: 'b', match: { value: 2 } },
        ],
      };
      expect(countFilter(filter, ['r1', 'r2'])).toEqual({
        must: [
          filter,
          {
            should: [
              { key: 'matched_rules', match: { any: ['r1', 'r2'] } },
              { key: 'source_rule', match: { any: ['r1', 'r2'] } },
            ],
          },
          { key: 'chunk_index', match: { value: 0 } },
        ],
      });
    },
  );
});
