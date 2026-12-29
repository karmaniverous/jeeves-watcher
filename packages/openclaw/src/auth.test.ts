import type { PluginApi, ToolDescriptor } from '@karmaniverous/jeeves';
import { afterEach, describe, expect, it, vi } from 'vitest';

import register from './index.js';

const KEY = 'plugin-auth-secret';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function setUp(overrides: Partial<PluginApi> = {}) {
  const tools = new Map<string, ToolDescriptor>();
  const logger = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
  register({
    registerTool: (tool) => {
      tools.set(tool.name, tool);
    },
    logger,
    ...overrides,
  });
  return { tools, logger };
}

function stubFetch(status = 200) {
  // A fresh Response per call: the SDK path clones and reads it.
  const fetchMock = vi.fn<
    (url: string, init?: RequestInit) => Promise<Response>
  >(() =>
    Promise.resolve(
      new Response(status === 200 ? '{}' : '{"error":"Unauthorized"}', {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('a refused tool call', () => {
  // Every tool reports core's `HTTP <status>: <body>`; the key guidance is in
  // the skill's troubleshooting section (spec #281 D31).
  it(
    'reports a refused call as an error, without the key',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A call that the service refused looks to the agent as if it had worked.',
      },
    },
    async () => {
      stubFetch(401);
      const spies = (['log', 'warn', 'error', 'info', 'debug'] as const).map(
        (level) => vi.spyOn(console, level).mockImplementation(() => undefined),
      );
      const { tools, logger } = setUp({ pluginConfig: { apiKey: KEY } });
      const result = await tools
        .get('watcher_set_metadata')!
        .execute('1', { path: 'a.md', metadata: { k: 'v' } });
      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain(
        'HTTP 401: {"error":"Unauthorized"}',
      );

      const logged = JSON.stringify([
        ...spies.map((spy) => spy.mock.calls),
        ...Object.values(logger).map((fn) => fn.mock.calls),
        result,
      ]);
      expect(logged).not.toContain(KEY);
    },
  );
});
