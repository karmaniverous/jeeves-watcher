import { WATCHER_CATALOG } from '@karmaniverous/jeeves-watcher-core';
import type { FastifyInstance } from 'fastify';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { VirtualRuleStore } from '../rules/virtualRules';
import { stub } from '../test/stub';
import type { ApiServerOptions } from './apiServerOptions';
import { createApiServer } from './index';

const API_KEY = 'route-auth-test-key';

const config = stub<JeevesWatcherConfig>({
  watch: { paths: ['**/*.md'], ignored: [] },
  embedding: { provider: 'mock', model: 'test', dimensions: 3 },
  vectorStore: { url: 'http://127.0.0.1:9', collectionName: 'test' },
  api: { apiKey: API_KEY, cacheTtlMs: 0 },
});

/** Stub collaborators: auth rejects before any handler runs. */
const options = stub<ApiServerOptions>({
  config,
  configPath: '/tmp/jeeves-watcher-route-auth/config.json',
  processor: stub({}),
  vectorStore: stub({
    getCollectionInfo: () =>
      Promise.resolve({ pointCount: 0, dimensions: 3, payloadFields: {} }),
  }),
  embeddingProvider: stub({}),
  logger: pino({ level: 'silent' }),
  descriptor: stub({}),
  issuesManager: stub({}),
  valuesManager: stub({}),
  virtualRuleStore: new VirtualRuleStore(),
  vcsCoordinator: stub({ getRoots: () => [] }),
});

/** One registered method + path. */
interface RegisteredRoute {
  method: string;
  path: string;
}

/**
 * Flatten Fastify's `printRoutes({ commonPrefix: false })` tree, e.g.
 * `├── /search (POST)` / `│   └── /facets (GET, HEAD)`, into full paths.
 */
function parseRoutes(tree: string): RegisteredRoute[] {
  const stack: string[] = [];
  const routes: RegisteredRoute[] = [];
  for (const line of tree.split('\n')) {
    const match = /^(.*?)[├└]── (\S+)(?: \(([^)]+)\))?$/u.exec(line);
    if (!match) continue;
    const [, indent, segment, methods] = match;
    const depth = indent.length / 4;
    stack.length = depth;
    const path = `${stack.join('')}${segment}`;
    stack.push(segment);
    for (const method of methods ? methods.split(', ') : []) {
      routes.push({ method, path });
    }
  }
  return routes;
}

/** A concrete URL for a route path (fills `:param` segments). */
const concrete = (path: string) => path.replace(/:[^/]+/g, 'x');

const OPEN_PATHS = new Set(['/status', '/openapi.json']);

const isOpen = ({ method, path }: RegisteredRoute) =>
  OPEN_PATHS.has(path) && (method === 'GET' || method === 'HEAD');

let app: FastifyInstance;
let routes: RegisteredRoute[];

beforeAll(async () => {
  app = createApiServer(options);
  await app.ready();
  routes = parseRoutes(app.printRoutes({ commonPrefix: false }));
});

afterAll(async () => {
  await app.close();
});

describe('api.apiKey covers every registered route', () => {
  it(
    'returns 401 without a token on every route except the open ones',
    {
      meta: {
        harm: 'access',
        catches: 'A route answers a request that carries no API key.',
      },
    },
    async () => {
      const guarded = routes.filter((r) => !isOpen(r));
      expect(guarded.length).toBeGreaterThanOrEqual(
        WATCHER_CATALOG.entries.length - 1,
      );
      for (const route of guarded) {
        const res = await app.inject({
          method: route.method as 'GET',
          url: concrete(route.path),
        });
        expect([route, res.statusCode]).toEqual([route, 401]);
        // HEAD responses carry no body.
        const body = route.method === 'HEAD' ? undefined : res.json<unknown>();
        expect([route, body]).toEqual([
          route,
          route.method === 'HEAD'
            ? undefined
            : {
                statusCode: 401,
                code: 'WATCHER_UNAUTHORIZED',
                error: 'Unauthorized',
                message:
                  'A valid API key is required: send Authorization: Bearer <key>.',
              },
        ]);
      }
    },
  );

  it(
    'returns 401 with a wrong token on every route except the open ones',
    {
      meta: {
        harm: 'access',
        catches: 'A route answers a request that carries a wrong API key.',
      },
    },
    async () => {
      for (const route of routes.filter((r) => !isOpen(r))) {
        const res = await app.inject({
          method: route.method as 'GET',
          url: concrete(route.path),
          headers: { authorization: 'Bearer not-the-key' },
        });
        expect([route, res.statusCode]).toEqual([route, 401]);
      }
    },
  );
});
