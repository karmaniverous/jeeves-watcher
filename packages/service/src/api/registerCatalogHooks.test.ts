/**
 * @module api/registerCatalogHooks.test
 * The request bodies of older releases that `registerCatalog` still accepts, on the real server with a config file in a temp directory.
 */

import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { FastifyInstance } from 'fastify';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { watcherDescriptor } from '../descriptor';
import type { IssuesManager } from '../issues';
import type { SourceOperationsProvider } from '../processor/SourceOperations';
import type { WatcherProcessor } from '../processor/types';
import type { PausableQueue } from '../queue/pausable';
import { VirtualRuleStore } from '../rules/virtualRules';
import { stub } from '../test/stub';
import type { ValuesManager } from '../values';
import type { VectorStoreClient } from '../vectorStore';
import type { ApiServerOptions } from './apiServerOptions';
import { createApiServer } from './index';

const config: JeevesWatcherConfig = {
  watch: { paths: ['**/*.md'], ignored: [] },
  embedding: { provider: 'mock', model: 'mock', dimensions: 3 },
  vectorStore: { url: 'http://127.0.0.1:9', collectionName: 'test' },
};

let dir: string;
let configPath: string;
let app: FastifyInstance;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jw-older-bodies-'));
  configPath = join(dir, 'config.json');
  await writeFile(configPath, JSON.stringify(config), 'utf8');
  app = createApiServer(
    stub<ApiServerOptions>({
      config,
      configPath,
      descriptor: watcherDescriptor,
      logger: pino({ level: 'silent' }),
      queue: stub<PausableQueue>({}),
      processor: stub<WatcherProcessor>({
        sourceOperations: () =>
          stub<ReturnType<SourceOperationsProvider['sourceOperations']>>({}),
      }),
      vectorStore: stub<VectorStoreClient>({
        async *scroll() {
          // An empty collection.
        },
      }),
      issuesManager: stub<IssuesManager>({ getAll: () => ({}) }),
      valuesManager: stub<ValuesManager>({}),
      virtualRuleStore: new VirtualRuleStore(),
    }),
  );
});

afterEach(async () => {
  await app.close();
  await rm(dir, { recursive: true, force: true });
});

describe(
  'bodies of older releases',
  {
    meta: {
      harm: 'broken-upgrade',
      catches:
        'After an update a program written for an older release is refused, because it uses the old field name or sends no body.',
    },
  },
  () => {
    it('applies the deprecated config field of POST /config/apply', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/config/apply',
        payload: { config: { logging: { level: 'debug' } } },
      });

      expect(res.statusCode).toBe(200);
      expect(JSON.parse(await readFile(configPath, 'utf8'))).toMatchObject({
        logging: { level: 'debug' },
      });
    });

    it.each(['/config/apply', '/rebuild-metadata'])(
      'accepts POST %s without a body',
      async (url) => {
        const res = await app.inject({ method: 'POST', url });

        expect(res.statusCode).toBe(200);
      },
    );
  },
);
