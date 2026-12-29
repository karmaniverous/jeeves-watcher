import pino from 'pino';
import { afterEach, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { stub } from '../test/stub';
import { createEmbeddingAlert } from './healthAlert';

afterEach(() => {
  vi.unstubAllGlobals();
});

it(
  'sends an embedding outage to the alert address',
  {
    meta: {
      harm: 'silent-failure',
      catches: 'An alert address is set, but an outage is never sent to it.',
    },
  },
  async () => {
    const fetch = vi.fn().mockResolvedValue(new Response());
    vi.stubGlobal('fetch', fetch);
    const alert = createEmbeddingAlert({
      getConfig: () => ({
        embedding: stub<JeevesWatcherConfig['embedding']>({
          alertUrl: 'http://alerts/hook',
        }),
        vectorStore: { url: 'http://q:6333', collectionName: 'docs' },
      }),
      version: '1.0.0',
      logger: pino({ level: 'silent' }),
    });

    alert.onTransition({
      event: 'embedding_failed',
      at: '2026-11-04T00:01:00.000Z',
      failingSince: '2026-11-04T00:01:00.000Z',
      lastError: { at: '2026-11-04T00:01:00.000Z', code: 'http_503' },
    });
    await alert.settled();

    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      'http://alerts/hook',
      expect.objectContaining({
        body: expect.stringContaining('embedding_failed') as string,
      }),
    );
  },
);
