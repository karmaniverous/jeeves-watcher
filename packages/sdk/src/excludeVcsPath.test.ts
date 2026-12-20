/**
 * @module excludeVcsPath.test
 * `excludeVcsPath` against the 0.24.0 service (#320): an unconfirmed exclusion over the threshold rejects with a `WatcherError` carrying `WATCHER_CONFIRMATION_REQUIRED` and status 428, and a `dryRun` preview resolves with `{ dryRun, untracked }`. Injected fetch, no network.
 */

import { describe, expect, it } from 'vitest';

import { createWatcherClient } from './createWatcherClient';
import { type CannedResponse, mockFetch } from './test/mockFetch';
import { isWatcherError } from './WatcherError';

const client = (respond: CannedResponse) => {
  const mock = mockFetch(respond);
  return {
    mock,
    watcher: createWatcherClient({
      baseUrl: 'http://watcher.test:1936',
      fetch: mock.fetch,
    }),
  };
};

const REFUSED = {
  statusCode: 428,
  code: 'WATCHER_CONFIRMATION_REQUIRED',
  error: 'Precondition Required',
  message:
    'Nothing was excluded: 101 files would be untracked. Ask the user, then repeat with userConfirmed: true.',
};

describe('excludeVcsPath (#320)', () => {
  it('rejects an unconfirmed exclusion with the 428 code, status and message', async () => {
    const { watcher } = client({ status: 428, body: REFUSED });
    const err: unknown = await watcher
      .excludeVcsPath({ glob: '/data/x/**' })
      .catch((error: unknown) => error);
    expect(isWatcherError(err)).toBe(true);
    expect(err).toMatchObject({
      code: 'WATCHER_CONFIRMATION_REQUIRED',
      status: 428,
      message: REFUSED.message,
    });
  });

  it('sends userConfirmed and dryRun, and resolves with the preview', async () => {
    const { watcher, mock } = client({
      body: { dryRun: true, untracked: 101 },
    });
    const result = await watcher.excludeVcsPath({
      glob: '/data/x/**',
      userConfirmed: true,
      dryRun: true,
    });
    expect(result).toEqual({ dryRun: true, untracked: 101 });
    expect(mock.calls[0]?.body).toEqual({
      glob: '/data/x/**',
      userConfirmed: true,
      dryRun: true,
    });
  });
});
