import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../../test/stub';
import { createCatalogSearchHandler } from './searchHandler';

type Input = Parameters<ReturnType<typeof createCatalogSearchHandler>>[0];

function input(body: Input['body']): Input {
  return stub({ params: {}, query: {}, body });
}

describe('createCatalogSearchHandler', () => {
  const logger = pino({ level: 'silent' });

  describe('query plumbing', () => {
    const filter = { must: [{ key: 'domain', match: { value: 'email' } }] };

    function handlerWith(hybrid?: { enabled: boolean; textWeight: number }) {
      const embed = vi.fn().mockResolvedValue([[0.1, 0.2, 0.3]]);
      const search = vi.fn().mockResolvedValue([]);
      const hybridSearch = vi.fn().mockResolvedValue([]);
      const handler = createCatalogSearchHandler({
        embeddingProvider: stub({ embed }),
        vectorStore: stub({ search, hybridSearch }),
        logger,
        ...(hybrid ? { getHybridConfig: () => hybrid } : {}),
      });
      return { handler, embed, search, hybridSearch };
    }

    it(
      'passes filter and offset to a plain search',
      {
        meta: {
          harm: 'access',
          catches:
            "A search ignores its filter, so one user sees another user's documents.",
        },
      },
      async () => {
        const { handler, search } = handlerWith();
        await handler(
          input({ query: 'q', limit: 5, offset: 20, filter }),
          stub({}),
        );
        expect(search).toHaveBeenCalledWith([0.1, 0.2, 0.3], 5, filter, 20);
      },
    );

    it(
      'passes filter and offset to a hybrid search',
      {
        meta: {
          harm: 'access',
          catches:
            "A hybrid search ignores its filter, so one user sees another user's documents.",
        },
      },
      async () => {
        const { handler, hybridSearch, search } = handlerWith({
          enabled: true,
          textWeight: 0.4,
        });
        await handler(
          input({ query: 'q', limit: 5, offset: 20, filter }),
          stub({}),
        );
        expect(hybridSearch).toHaveBeenCalledWith(
          [0.1, 0.2, 0.3],
          'q',
          5,
          0.4,
          filter,
          20,
        );
        expect(search).not.toHaveBeenCalled();
      },
    );
  });
});
