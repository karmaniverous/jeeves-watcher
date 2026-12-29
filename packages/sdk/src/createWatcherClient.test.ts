/**
 * @module createWatcherClient.test
 * The client against an injected fetch: what a call sends, and that a refusal reaches the caller.
 */

import { describe, expect, it } from 'vitest';

import { createWatcherClient } from './createWatcherClient';
import { type CannedResponse, mockFetch } from './test/mockFetch';

const BASE = 'http://watcher.test:1936';

function client(respond: CannedResponse) {
  const { fetch, calls } = mockFetch(respond);
  return {
    calls,
    watcher: createWatcherClient({ baseUrl: `${BASE}/`, apiKey: 'k', fetch }),
  };
}

describe('createWatcherClient', () => {
  it(
    'posts a search with the key',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'After an update the client no longer sends the API key, so the service refuses every call.',
      },
    },
    async () => {
      const { watcher, calls } = client({ body: [] });
      await watcher.search({ query: 'q', limit: 2 });
      expect(calls[0]).toMatchObject({
        url: `${BASE}/search`,
        method: 'POST',
        body: { query: 'q', limit: 2 },
        headers: { authorization: 'Bearer k' },
      });
    },
  );

  it(
    "rejects with the service's code, status and message when it refuses a call",
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A call that the service refused looks as if it had worked.',
      },
    },
    async () => {
      const body = {
        statusCode: 503,
        code: 'WATCHER_NOT_AVAILABLE',
        error: 'Service Unavailable',
        message: 'Version control is busy on this root.',
      };
      const { watcher } = client({
        status: 503,
        body,
        headers: { 'retry-after': '30' },
      });
      await expect(
        watcher.excludeVcsPath({ glob: '/data/x/**' }),
      ).rejects.toMatchObject({
        code: body.code,
        status: 503,
        message: body.message,
        retryAfterMs: 30_000,
      });
    },
  );
});
