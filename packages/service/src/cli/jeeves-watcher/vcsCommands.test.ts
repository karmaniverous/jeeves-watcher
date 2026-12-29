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
  getFirstCallUrl,
  getFirstRequestBody,
  makeCli,
  mockFetch,
  mockJsonResponse,
} from '../../test/cliCommands';

let consoleLogSpy: MockInstance;
let consoleErrorSpy: MockInstance;
let stdoutSpy: MockInstance;

global.fetch = mockFetch;

beforeEach(() => {
  consoleLogSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  consoleErrorSpy = vi
    .spyOn(console, 'error')
    .mockImplementation(() => undefined);
  stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  mockFetch.mockReset();
  process.exitCode = undefined;
});

afterEach(() => {
  consoleLogSpy.mockRestore();
  consoleErrorSpy.mockRestore();
  stdoutSpy.mockRestore();
  process.exitCode = undefined;
});

const BASE = 'http://127.0.0.1:1936';
const run = (...args: string[]) =>
  makeCli().parseAsync(['node', 'test', 'vcs', ...args]);
const method = () =>
  (mockFetch.mock.calls[0]?.[1] as RequestInit | undefined)?.method;
const body = () => JSON.parse(getFirstRequestBody()) as unknown;
const printed = () => consoleLogSpy.mock.calls[0]?.[0] as string;

const REVERT = { restored: 1, files: ['/r/a.md'] };
const EXCLUDE = {
  ok: true,
  file: '/r/.gitignore',
  action: 'added',
  untracked: 0,
};

describe('vcs revert', () => {
  it(
    'POSTs glob, commit and --existing-only',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'vcs revert --existing-only also brings back deleted files.',
      },
    },
    async () => {
      mockJsonResponse(REVERT);
      await run('revert', '/r/**', 'abc', '--existing-only');
      expect(getFirstCallUrl()).toBe(`${BASE}/vcs/revert`);
      expect(method()).toBe('POST');
      expect(body()).toEqual({
        glob: '/r/**',
        commit: 'abc',
        existingOnly: true,
      });
      expect(printed()).toBe(JSON.stringify(REVERT, null, 2));
    },
  );
});

describe('vcs exclude', () => {
  it(
    'POSTs the glob with --root, --remove, --confirm (as userConfirmed) and --dry-run',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'vcs exclude --dry-run changes the repository.',
      },
    },
    async () => {
      mockJsonResponse(EXCLUDE);
      await run(
        'exclude',
        '/r/drafts/**',
        '--root',
        '/r',
        '--remove',
        '--confirm',
        '--dry-run',
      );
      expect(getFirstCallUrl()).toBe(`${BASE}/vcs/exclude`);
      expect(body()).toEqual({
        glob: '/r/drafts/**',
        root: '/r',
        remove: true,
        userConfirmed: true,
        dryRun: true,
      });
    },
  );
});
