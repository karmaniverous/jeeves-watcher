import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../../test/stub';
import { createCatalogRenderHandler } from './renderHandler';

type Input = Parameters<ReturnType<typeof createCatalogRenderHandler>>[0];

function input(body: Input['body']): Input {
  return stub({ params: {}, query: {}, body });
}

function deps(): Parameters<typeof createCatalogRenderHandler>[0] {
  return {
    processor: stub({
      renderFile: vi.fn().mockResolvedValue({
        renderAs: 'md',
        content: '# Rendered',
        rules: ['doc'],
        metadata: { title: 'Rendered' },
        transformed: true,
      }),
    }),
    getWatch: () => ({ paths: ['**/*.md'], ignored: [] }),
    logger: pino({ level: 'silent' }),
  };
}

describe('createCatalogRenderHandler', () => {
  it(
    'rejects a path outside the watched scope',
    {
      meta: {
        harm: 'access',
        catches: 'A render request shows a file outside the watched folders.',
      },
    },
    async () => {
      const handler = createCatalogRenderHandler(deps());

      // 'docs/a.txt' is not matched by the watch config's '**/*.md'.
      await expect(
        handler(input({ path: 'docs/a.txt' }), stub({})),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'WATCHER_PATH_NOT_WATCHED',
      });
    },
  );
});
