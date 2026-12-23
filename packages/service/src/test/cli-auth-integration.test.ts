/**
 * @module test/cli-auth-integration.test
 * Service integration (requires Qdrant): the CLI's API commands against the real Fastify API listening on 127.0.0.1 with api.apiKey set: authenticated requests succeed, unauthenticated ones get 401.
 */

import { API_KEY_ENV_VAR } from '@karmaniverous/jeeves-watcher-core';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { unauthorizedHint } from '../cli/jeeves-watcher/cliClient';
import { createWatcherCli } from '../cli/jeeves-watcher/program';

/** `<code>: <message>` of a 401, then the key hint (core prefixes `HTTP 401 `). */
const denied401 = (keySent: boolean) =>
  `WATCHER_UNAUTHORIZED: A valid API key is required: send Authorization: Bearer <key>.\n${unauthorizedHint(keySent)}`;
import { qdrantAvailable } from './harness/qdrant';
import { type ServiceHarness, startServiceHarness } from './harness/service';

const API_KEY = 'cli-integration-test-key';

/** Output and exit code of one CLI run. */
interface CliRun {
  stdout: string;
  stderr: string;
  exitCode: typeof process.exitCode;
}

describe.skipIf(!qdrantAvailable())(
  'CLI integration: API bearer key (requires Qdrant)',
  () => {
    let harness: ServiceHarness;
    let hostPort: string[];
    let port: string;

    beforeAll(async () => {
      harness = await startServiceHarness({
        label: 'cli_auth',
        apiKey: API_KEY,
        listen: true,
      });
      const url = new URL(harness.baseUrl!);
      port = url.port;
      hostPort = ['--host', url.hostname, '--port', port];
    });

    afterAll(async () => {
      await harness.close();
    });

    beforeEach(() => {
      // A key in the developer's environment must not leak into the runs.
      vi.stubEnv(API_KEY_ENV_VAR, undefined);
    });

    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      process.exitCode = undefined;
    });

    /**
     * Run the real service CLI (core commands + watcher commands + shared API
     * client). `target` addresses the harness (core `config` takes no --host).
     */
    async function runCli(
      args: string[],
      target: string[] = hostPort,
    ): Promise<CliRun> {
      const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
      const err = vi
        .spyOn(console, 'error')
        .mockImplementation(() => undefined);
      const cli = createWatcherCli().exitOverride();
      await cli.parseAsync(['node', 'jeeves-watcher', ...args, ...target]);
      const exitCode = process.exitCode;
      process.exitCode = undefined;
      return {
        stdout: log.mock.calls.flat().map(String).join('\n'),
        stderr: err.mock.calls.flat().map(String).join('\n'),
        exitCode,
      };
    }

    it('succeeds with --api-key', async () => {
      const run = await runCli(['issues', '--api-key', API_KEY]);
      expect(run.exitCode).toBeUndefined();
      expect(run.stderr).toBe('');
      expect(JSON.parse(run.stdout)).toEqual({ count: 0, issues: {} });
    });

    it('succeeds with JEEVES_WATCHER_API_KEY on a POST route', async () => {
      vi.stubEnv(API_KEY_ENV_VAR, API_KEY);
      const run = await runCli(['scan', '--limit', '1']);
      expect(run.exitCode).toBeUndefined();
      expect(JSON.parse(run.stdout)).toMatchObject({ points: [] });
    });

    it('core config query succeeds with the key and gets 401 without', async () => {
      const target = ['--port', port];
      const ok = await runCli(
        ['config', '$.search', '--api-key', API_KEY],
        target,
      );
      expect(ok.exitCode).toBeUndefined();
      expect(JSON.parse(ok.stdout)).toHaveProperty('result');

      const denied = await runCli(['config'], target);
      expect(denied.exitCode).toBe(1);
      expect(denied.stderr).toBe(
        `Config query failed: HTTP 401 ${denied401(false)}`,
      );
    });

    it('gets 401 with guidance when no key is supplied', async () => {
      const run = await runCli(['issues']);
      expect(run.exitCode).toBe(1);
      expect(run.stdout).toBe('');
      expect(run.stderr).toBe(denied401(false));
    });

    it('gets 401 for a wrong key and never prints it', async () => {
      const run = await runCli(['issues', '--api-key', 'wrong-key']);
      expect(run.exitCode).toBe(1);
      expect(run.stderr).toBe(denied401(true));
      expect(`${run.stdout}${run.stderr}`).not.toContain('wrong-key');
    });
  },
);
