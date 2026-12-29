import type * as crypto from 'node:crypto';

import Fastify, { type FastifyInstance } from 'fastify';
import type pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { registerApiKeyAuth } from './apiKeyAuth';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof crypto>();
  return { ...actual, timingSafeEqual: vi.fn(actual.timingSafeEqual) };
});

const KEY = 'test-key-0123456789';

describe('registerApiKeyAuth', () => {
  let app: FastifyInstance | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  function build(apiKey: string | undefined, logger?: pino.Logger) {
    app = Fastify({ logger: false });
    registerApiKeyAuth(app, apiKey, logger);
    app.get('/status', () => ({ ok: true }));
    app.get('/config', () => ({ config: true }));
    app.post('/search', () => ({ results: [] }));
    return app;
  }

  it(
    'fails closed for an empty configured key',
    {
      meta: {
        harm: 'access',
        catches:
          'An empty API key counts as a key, so anyone who sends an empty one gets in.',
      },
    },
    async () => {
      const server = build('');
      const res = await server.inject({
        method: 'GET',
        url: '/config',
        headers: { authorization: 'Bearer ' },
      });
      expect(res.statusCode).toBe(401);
    },
  );

  it(
    'never logs the presented token',
    {
      meta: {
        harm: 'secrets',
        catches: 'A refused request writes the token it presented to the log.',
      },
    },
    async () => {
      const calls: unknown[][] = [];
      const record = (...args: unknown[]) => {
        calls.push(args);
      };
      const logger = stub<pino.Logger>({
        trace: record,
        debug: record,
        info: record,
        warn: record,
        error: record,
        fatal: record,
      });
      const server = build(KEY, logger);
      const presented = 'presented-secret-token-value';

      const res = await server.inject({
        method: 'GET',
        url: '/config?q=1',
        headers: { authorization: `Bearer ${presented}` },
      });

      expect(res.statusCode).toBe(401);
      expect(calls.length).toBeGreaterThan(0);
      const logged = JSON.stringify(calls);
      expect(logged).not.toContain(presented);
      expect(logged).not.toContain(KEY);
    },
  );
});
