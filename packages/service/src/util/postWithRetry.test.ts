import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { postWithRetry } from './postWithRetry';

const fast = { baseDelayMs: 1, maxDelayMs: 1 };

function spyLogger() {
  const warn = vi.fn();
  const error = vi.fn();
  return { logger: stub<pino.Logger>({ warn, error }), warn, error };
}

/** A local server answering each request with `handler`. */
async function serve(
  handler: Parameters<typeof createServer>[1],
): Promise<{ url: string; server: Server; hits: () => number }> {
  let hits = 0;
  const server = createServer((req, res) => {
    hits++;
    handler?.(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}/hook`,
    server,
    hits: () => hits,
  };
}

const servers: Server[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const s of servers.splice(0)) {
    s.closeAllConnections();
    await new Promise((r) => s.close(r));
  }
});

describe('postWithRetry', () => {
  it(
    'gives up after three attempts, logs with the extra fields, and returns false',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'An alert that could not be delivered leaves no trace.',
      },
    },
    async () => {
      const target = await serve((_req, res) => {
        res.statusCode = 500;
        res.end();
      });
      servers.push(target.server);
      const { logger, error } = spyLogger();
      await expect(
        postWithRetry(target.url, {}, logger, {
          label: 'Alert',
          logFields: { event: 'embedding_failed' },
          retry: fast,
        }),
      ).resolves.toBe(false);
      expect(target.hits()).toBe(3);
      expect(error).toHaveBeenCalledWith(
        expect.objectContaining({ url: target.url, event: 'embedding_failed' }),
        'Alert delivery failed; giving up',
      );
    },
  );
});
