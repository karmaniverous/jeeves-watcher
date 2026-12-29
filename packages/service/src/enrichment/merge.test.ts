import { describe, expect, it } from 'vitest';

import { mergeEnrichment } from './merge';

describe('mergeEnrichment', () => {
  it(
    'scalar: enrichment overwrites inferred',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A rule replaces a value that was set by hand.',
      },
    },
    () => {
      const result = mergeEnrichment(
        { domain: 'inferred' },
        { domain: 'enriched' },
      );
      expect(result.domain).toBe('enriched');
    },
  );
});
