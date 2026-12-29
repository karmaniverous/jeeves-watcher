import type { DocumentResult } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { runSourceScope } from './reindexSourceScopes';

const logger = pino({ level: 'silent' });

describe('runSourceScope outcomes', () => {
  it(
    'counts and lists unresolved references as failed without processing them',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A document whose rule could not be looked up is left out of a reindex without a word.',
      },
    },
    async () => {
      const processNow = vi.fn((ref: string) =>
        Promise.resolve(
          stub<DocumentResult>({ source: ref, status: 'indexed' }),
        ),
      );

      const outcome = await runSourceScope(
        {
          total: 2,
          targets: [{ ref: 'app://ok', rule: 'r' }],
          unresolved: ['app://lookup-failed'],
          queue: { processNow },
          force: false,
        },
        { concurrency: 1, logger, onProcessed: vi.fn() },
      );

      expect(outcome.counts).toEqual({
        indexed: 1,
        unchanged: 0,
        deleted: 0,
        failed: 1,
      });
      expect(outcome.failed).toEqual(['app://lookup-failed']);
      expect(processNow).toHaveBeenCalledExactlyOnceWith('app://ok', 'r', {
        force: false,
      });
    },
  );
});
