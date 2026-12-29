import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { createCatalogRenderHandler } from './renderHandler';

function input(body: Record<string, unknown>) {
  return { params: {}, query: {}, body } as never;
}

function deps(overrides: Record<string, unknown> = {}) {
  return {
    processor: {
      renderFile: vi.fn().mockResolvedValue({
        renderAs: 'md',
        content: '# Rendered',
        rules: ['doc'],
        metadata: { title: 'Rendered' },
        transformed: true,
      }),
      sourceOperations: () => ({
        storedRule: () => Promise.resolve('chat'),
        render: () =>
          Promise.resolve({
            kind: 'ok',
            result: {
              renderAs: 'md',
              content: '# Chat',
              rules: ['chat'],
              metadata: {},
            },
          }),
      }),
      ...overrides,
    } as never,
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
        handler(input({ path: 'docs/a.txt' }), {} as never),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'WATCHER_PATH_NOT_WATCHED',
      });
    },
  );
});
