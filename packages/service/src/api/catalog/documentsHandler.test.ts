import type {
  DocumentRejectionError,
  DocumentResult,
} from '@karmaniverous/jeeves-watcher-core';
import Fastify, { type FastifyInstance } from 'fastify';
import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { withoutSourceSupport } from '../../app/sources';
import type { DocumentProcessorInterface } from '../../processor';
import type { SourceOperationsInterface } from '../../processor/SourceOperations';
import { registerCatalogEntries } from '../../test/catalogRoutes';
import { stub } from '../../test/stub';
import { registerApiKeyAuth } from '../apiKeyAuth';
import { createCatalogDocumentsHandler } from './documentsHandler';

const logger = pino({ level: 'silent' });
const OK = 'app://chat/thread/1';

/** validate(): unknown source names and rules prefixed `missing` fail. */
function validate(
  ref: string,
  rule: string,
): DocumentRejectionError | undefined {
  if (!ref.startsWith('app://')) {
    return { code: 'unknown_source', message: 'not configured' };
  }
  if (rule.startsWith('missing')) {
    return { code: 'rule_missing', message: 'no such rule' };
  }
  return undefined;
}

function setup(
  options: {
    queue?: boolean;
    ops?: boolean;
    enqueue?: boolean;
    processNow?: (ref: string, rule: string) => Promise<DocumentResult>;
    apiKey?: string;
  } = {},
) {
  const ops = { validate: vi.fn(validate) };
  const processor =
    options.ops === false
      ? withoutSourceSupport(stub<DocumentProcessorInterface>({}))
      : { sourceOperations: () => stub<SourceOperationsInterface>(ops) };
  const queue = {
    enqueue: vi.fn().mockReturnValue(options.enqueue ?? true),
    processNow: vi.fn(
      options.processNow ??
        ((source: string) =>
          Promise.resolve<DocumentResult>({
            source,
            status: 'indexed',
            chunks: 1,
            matched_rules: ['r'],
          })),
    ),
  };
  const app = Fastify({ logger: false });
  if (options.apiKey) registerApiKeyAuth(app, options.apiKey, logger);
  void registerCatalogEntries(app, {
    notifyDocuments: createCatalogDocumentsHandler({
      processor,
      sourceQueue: options.queue === false ? undefined : queue,
      logger,
    }),
  });
  return { app, queue, ops };
}

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

async function post(
  ctx: ReturnType<typeof setup>,
  payload: unknown,
  url = '/documents',
  headers: Record<string, string> = {},
) {
  app = ctx.app;
  const res = await ctx.app.inject({
    method: 'POST',
    url,
    payload: payload as object,
    headers,
  });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
}

const doc = (source: string, rule = 'r') => ({ source, rule });

describe('POST /documents (asynchronous, default)', () => {
  it(
    'rejects with queue_stopped when the queue refuses work',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A notification the queue refused is reported as accepted.',
      },
    },
    async () => {
      const { status, body } = await post(setup({ enqueue: false }), {
        documents: [doc(OK)],
      });
      expect(status).toBe(202);
      expect(body).toMatchObject({
        accepted: [],
        rejected: [{ source: OK, error: { code: 'queue_stopped' } }],
      });
    },
  );
});
