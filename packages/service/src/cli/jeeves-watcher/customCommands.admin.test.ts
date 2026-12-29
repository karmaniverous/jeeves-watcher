import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';

import {
  getFirstRequestBody,
  makeCli,
  mockFetch,
  mockJsonResponse,
} from '../../test/cliCommands';

let consoleLogSpy: MockInstance;
let consoleErrorSpy: MockInstance;

global.fetch = mockFetch;

beforeEach(() => {
  consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  consoleErrorSpy = vi
    .spyOn(console, 'error')
    .mockImplementation(() => undefined);
  mockFetch.mockClear();
});

afterEach(() => {
  consoleLogSpy.mockRestore();
  consoleErrorSpy.mockRestore();
});

// --- reindex ---

describe('reindex command', () => {
  it(
    'sends dryRun with --dry-run (#257)',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'reindex --dry-run starts a real reindex.',
      },
    },
    async () => {
      const cli = makeCli();
      mockJsonResponse({ scope: 'prune', dryRun: true, plan: {} });

      await cli.parseAsync([
        'node',
        'test',
        'reindex',
        '--scope',
        'prune',
        '--dry-run',
      ]);

      expect(JSON.parse(getFirstRequestBody())).toEqual({
        scope: 'prune',
        dryRun: true,
      });
    },
  );
});
