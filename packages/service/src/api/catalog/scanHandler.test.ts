import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../../test/stub';
import { createCatalogScanHandler } from './scanHandler';

type Input = Parameters<ReturnType<typeof createCatalogScanHandler>>[0];

function input(body: Input['body']): Input {
  return stub({ params: {}, query: {}, body });
}

describe('createCatalogScanHandler', () => {
  const logger = pino({ level: 'silent' });

  it(
    'passes the filter on to a scan and to a count',
    {
      meta: {
        harm: 'access',
        catches:
          "A scan ignores its filter, so one user sees another user's documents.",
      },
    },
    async () => {
      const scrollPage = vi.fn().mockResolvedValue({ points: [] });
      const count = vi.fn().mockResolvedValue(1);
      const handler = createCatalogScanHandler({
        vectorStore: stub({ scrollPage, count }),
        logger,
      });
      const filter = { must: [{ key: 'domain', match: { value: 'x' } }] };

      const result = await handler(
        input({ filter, limit: 7, cursor: 'c1', fields: ['file_path'] }),
        stub({}),
      );

      expect(scrollPage).toHaveBeenCalledWith(filter, 7, 'c1', ['file_path']);
      expect(result).toEqual({
        status: 200,
        body: { points: [], cursor: null },
      });

      await handler(input({ filter, countOnly: true }), stub({}));
      expect(count).toHaveBeenCalledWith(filter);
    },
  );
});
