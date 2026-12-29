import type { FastifyInstance } from 'fastify';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { VirtualRuleStore } from '../rules/virtualRules';
import { createApiServer } from './index';

// Mock executeReindex
vi.mock('./executeReindex', async (importOriginal) => ({
  ...(await importOriginal()),
  executeReindex: vi.fn().mockResolvedValue({
    filesProcessed: 0,
    durationMs: 0,
    errors: 0,
  }),
}));

// Mock buildTemplateEngineAndCustomMapLib
vi.mock('../app/initialization', () => ({
  buildTemplateEngineAndCustomMapLib: vi.fn().mockResolvedValue({
    templateEngine: {},
    customMapLib: {},
  }),
}));

import { stub } from '../test/stub';
import { executeReindex } from './executeReindex';

const executeReindexMock = vi.mocked(executeReindex);

describe('onRulesChanged auto-reindex (Fix 21)', () => {
  const apps: FastifyInstance[] = [];

  function makeServer(virtualRuleStore: VirtualRuleStore) {
    const app = createApiServer({
      descriptor: stub({ name: 'watcher' }),
      processor: stub({
        updateRules: vi.fn(),
      }),
      vectorStore: stub({}),
      embeddingProvider: stub({}),
      queue: stub({}),
      config: stub({
        watch: { paths: ['c:/data/**/*.md'], ignored: [] },
        api: {},
        vectorStore: stub({ collectionName: 'test' }),
        inferenceRules: [],
      }),
      getConfig: () =>
        stub({
          watch: { paths: ['c:/data/**/*.md'], ignored: [] },
          api: {},
          vectorStore: stub({ collectionName: 'test' }),
          inferenceRules: [],
        }),
      logger: stub({
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
        child: vi.fn().mockReturnThis(),
      }),
      issuesManager: stub({ getAll: vi.fn().mockReturnValue({}) }),
      valuesManager: stub({}),
      configPath: '/tmp/config.json',
      virtualRuleStore,
    });
    apps.push(app);
    return app;
  }

  // Pay one-time cold-start costs here, not inside a timed test (#243):
  // the first Fastify() lazily requires ajv/fast-json-stringify (~250 CJS
  // modules), the first inject() lazily requires light-my-request, and the
  // first VirtualRuleStore.register() does the first ajv rule compile.
  beforeAll(async () => {
    const app = makeServer(new VirtualRuleStore());
    await app.ready();
    await app.inject({
      method: 'POST',
      url: '/rules/register',
      payload: {
        source: 'warm-up',
        rules: [
          {
            name: 'warm-up',
            description: 'warm-up',
            match: {
              type: 'object',
              properties: {
                file: {
                  type: 'object',
                  properties: { path: { type: 'string', glob: '**/warm/**' } },
                },
              },
            },
            schema: [{ type: 'object', properties: {} }],
          },
        ],
      },
    });
    await Promise.all(apps.splice(0).map((a) => a.close()));
  });

  beforeEach(() => {
    executeReindexMock.mockClear();
  });

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  it(
    'triggers rules reindex with extracted globs after rule registration',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A newly registered rule is not applied to the files that are already indexed.',
      },
    },
    async () => {
      const store = new VirtualRuleStore();
      const app = makeServer(store);
      await app.ready();

      const rules = [
        {
          name: 'meta-rule',
          description: 'Match meta files',
          match: {
            type: 'object',
            properties: {
              file: {
                type: 'object',
                properties: {
                  path: { type: 'string', glob: '**/.meta/**' },
                },
              },
            },
          },
          schema: [
            {
              type: 'object',
              properties: { domains: { type: 'string', set: 'meta' } },
            },
          ],
        },
      ];

      const response = await app.inject({
        method: 'POST',
        url: '/rules/register',
        payload: { source: 'test-plugin', rules },
      });

      expect(response.statusCode).toBe(200);

      // executeReindex is invoked synchronously by the route handler, so the
      // call is recorded before inject() resolves — no settle delay needed.
      // It should have been called with scope 'rules' and the extracted globs.
      const reindexCalls = executeReindexMock.mock.calls.filter(
        (call) => call[1].scope === 'rules',
      );
      expect(reindexCalls.length).toBeGreaterThanOrEqual(1);

      expect(reindexCalls[0]).toBeDefined();
      expect(reindexCalls[0][1].path).toEqual(['**/.meta/**']);
    },
  );
});
