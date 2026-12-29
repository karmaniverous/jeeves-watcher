import { SERVER_ERROR_MESSAGE } from '@karmaniverous/jeeves/fastify';
import Fastify, { type FastifyInstance } from 'fastify';
import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { registerApiHooks } from './apiHooks';
import { ScanInProgress } from './errors';

let app: FastifyInstance | undefined;

function build(apiKey?: string, logger = pino({ level: 'silent' })) {
  const instance = Fastify({ logger: false });
  app = instance;
  registerApiHooks(instance, apiKey, logger);
  instance.post('/echo', (request) => request.body);
  instance.get('/boom', () => {
    throw new Error('secret connection string');
  });
  instance.get('/teapot', () => {
    throw Object.assign(new Error('short and stout'), { statusCode: 418 });
  });
  instance.get('/scan', () => {
    throw new ScanInProgress();
  });
  return instance;
}

afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('registerApiHooks', () => {
  it(
    'masks an uncaught error and logs it through the watcher logger',
    {
      meta: {
        harm: 'secrets',
        catches:
          'An unexpected error sends its text, which can hold a key or an internal address, to the caller.',
      },
    },
    async () => {
      const logger = pino({ level: 'silent' });
      const error = vi.spyOn(logger, 'error');
      const res = await build(undefined, logger).inject({
        method: 'GET',
        url: '/boom',
      });
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({
        statusCode: 500,
        error: 'Internal Server Error',
        message: SERVER_ERROR_MESSAGE,
      });
      expect(res.body).not.toContain('secret');
      expect(error).toHaveBeenCalled();
    },
  );
});
