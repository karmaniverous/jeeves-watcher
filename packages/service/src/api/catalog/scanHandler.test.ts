import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { createCatalogScanHandler } from './scanHandler';

function input(body: Record<string, unknown>) {
  return { params: {}, query: {}, body } as never;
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
        vectorStore: { scrollPage, count: vi.fn() } as never,
        logger,
      });
      const filter = { must: [{ key: 'domain', match: { value: 'x' } }] };

      const result = await handler(
        input({ filter, limit: 7, cursor: 'c1', fields: ['file_path'] }),
        {} as never,
      );

      expect(scrollPage).toHaveBeenCalledWith(filter, 7, 'c1', ['file_path']);
      expect(result).toEqual({
        status: 200,
        body: { points: [], cursor: null },
      });
    },
  );
});
