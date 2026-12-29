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
    'passes filter, limit, cursor and fields through and answers a last page with a null cursor',
    {
      meta: {
        harm: 'access',
        catches:
          "A scan ignores its filter, so one user sees another user's documents.",
      },
    },
    async () => {
      const scrollPage = vi.fn().mockResolvedValue({ points: [] });
      const handler = createCatalogScanHandler({
        vectorStore: stub({ scrollPage, count: vi.fn() }),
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
    },
  );
});
