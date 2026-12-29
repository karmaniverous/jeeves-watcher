import { Command } from '@commander-js/extra-typings';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { unauthorizedHint } from './cliClient';
import { registerCustomCommands } from './customCommands';

/** The watcher's 401 body (0.22.0). */
const UNAUTHORIZED_BODY = {
  statusCode: 401,
  code: 'WATCHER_UNAUTHORIZED',
  error: 'Unauthorized',
  message: 'A valid API key is required: send Authorization: Bearer <key>.',
};

const SECRET = 'unit-test-secret-key';

const fetchMock =
  vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

/** Answer every request with `status` and a JSON body. */
function respond(status: number, data: unknown = {}): void {
  fetchMock.mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(data), {
        status,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
}

/** Run a CLI command; return everything written to stdout and stderr. */
async function runCli(args: string[]): Promise<string> {
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const cli = new Command().exitOverride();
  registerCustomCommands(cli);
  await cli.parseAsync(['node', 'test', ...args]);
  return [...log.mock.calls, ...err.mock.calls].flat().map(String).join('\n');
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  process.exitCode = undefined;
});

describe('CLI commands', () => {
  it(
    'prints <code>: <message> and the rejected-key hint on 401, exits 1, never prints the key',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A command that the service refused ends with exit code 0.',
      },
    },
    async () => {
      respond(401, UNAUTHORIZED_BODY);
      const output = await runCli(['scan', '--api-key', SECRET]);
      expect(output).toBe(
        `WATCHER_UNAUTHORIZED: A valid API key is required: send Authorization: Bearer <key>.\n${unauthorizedHint(true)}`,
      );
      expect(output).not.toContain(SECRET);
      expect(process.exitCode).toBe(1);
    },
  );
});
