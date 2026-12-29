import { SERVER_ERROR_MESSAGE } from '@karmaniverous/jeeves/fastify';
import Fastify, { type FastifyInstance } from 'fastify';
import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { withoutSourceSupport } from '../../app/sources';
import type { InferenceRule, JeevesWatcherConfig } from '../../config/types';
import type {
  DocumentProcessorInterface,
  WatcherProcessor,
} from '../../processor';
import { compileRules } from '../../rules/compile';
import { registerCatalogEntries } from '../../test/catalogRoutes';
import { stub } from '../../test/stub';
import { createCatalogMetadataHandler } from './metadataHandler';

const REF = 'app://chat/1';

/** A rule declaring `priority: integer`. */
const typedRule = (name: string): InferenceRule => ({
  name,
  description: name,
  match: { type: 'object' },
  schema: [{ type: 'object', properties: { priority: { type: 'integer' } } }],
});

const config = stub<JeevesWatcherConfig>({
  watch: { paths: ['**/*.md'], ignored: [] },
  inferenceRules: [typedRule('docs')],
});

let app: FastifyInstance | undefined;

afterEach(async () => {
  await app?.close();
  app = undefined;
});

/** Build the route over a processor stub. */
function build(options: {
  storedRule?: string | null;
  sources?: boolean;
  virtual?: InferenceRule[];
}) {
  // The processor's own lookup over the merged rule set (config, then virtual).
  const compiled = compileRules([
    ...(config.inferenceRules ?? []),
    ...(options.virtual ?? []),
  ]);
  const ops = {
    storedRule: vi.fn(() => Promise.resolve(options.storedRule ?? null)),
    compiledRule: (name: string) => compiled.find((c) => c.rule.name === name),
    updateMetadata: vi.fn(() => Promise.resolve({})),
  };
  const processMetadataUpdate = vi.fn(() => Promise.resolve(null));
  const processor =
    options.sources === false
      ? withoutSourceSupport(
          stub<DocumentProcessorInterface>({
            processMetadataUpdate,
          }),
        )
      : stub<WatcherProcessor>({
          processMetadataUpdate,
          sourceOperations: () => stub(ops),
        });
  const server = Fastify();
  app = server;
  void registerCatalogEntries(server, {
    setMetadata: createCatalogMetadataHandler({
      processor,
      getConfig: () => config,
      logger: pino({ level: 'silent' }),
    }),
  });
  return { processMetadataUpdate, ops };
}

const post = async (payload: object) => {
  if (!app) throw new Error('build() first');
  const res = await app.inject({ method: 'POST', url: '/metadata', payload });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
};

describe('POST /metadata', () => {
  it(
    'answers 500, not 404, when the stored-point read fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A failed read is reported as "not indexed", so the caller gives up on metadata that was never saved.',
      },
    },
    async () => {
      const { ops } = build({ storedRule: 'docs' });
      ops.storedRule.mockRejectedValueOnce(new Error('qdrant down'));
      const res = await post({ source: REF, metadata: { priority: 1 } });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({
        statusCode: 500,
        error: 'Internal Server Error',
        message: SERVER_ERROR_MESSAGE,
      });
      expect(ops.updateMetadata).not.toHaveBeenCalled();
    },
  );
});
