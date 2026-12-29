/**
 * Tests for non-interactive git network execution.
 *
 * The behavioural tests run real git against a local HTTP server that always
 * answers 401, with a credential helper configured in an isolated global
 * config file that records every invocation. No network. The vitest setup
 * file already makes git ignore the machine's system config (e.g. Git
 * Credential Manager) and disables every prompt path; see `test/git`.
 *
 * Git children run from a directory outside the temp dir, so a stray process
 * can never hold the temp dir open at cleanup, and their kill timeout is below
 * the suite's test timeout, so every awaited child has exited before cleanup.
 */

import { inspect } from 'node:util';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { GIT_BASE_ARGS } from './gitExec';
import {
  buildAuthHeader,
  buildGitNetworkArgs,
  gitPushNonInteractive,
} from './gitNetwork';
import type * as GitProcessModule from './gitProcess';
import { execGit } from './gitProcess';

vi.mock('./gitProcess', async (importOriginal) => {
  const actual = await importOriginal<typeof GitProcessModule>();
  return { ...actual, execGit: vi.fn(actual.execGit) };
});

describe('gitPushNonInteractive', () => {
  const lastCall = () => {
    const call = vi.mocked(execGit).mock.calls.at(-1);
    if (!call) throw new Error('execGit was not called');
    return call;
  };
  const lastArgs = () => lastCall()[0];
  /** Config entries passed to git via GIT_CONFIG_* in the last call. */
  const lastConfig = (): [string, string][] => {
    const { env = {} } = lastCall()[1];
    const count = Number(env.GIT_CONFIG_COUNT ?? 0);
    const entries: [string, string][] = [];
    for (let i = 0; i < count; i++) {
      entries.push([
        env[`GIT_CONFIG_KEY_${String(i)}`] ?? '',
        env[`GIT_CONFIG_VALUE_${String(i)}`] ?? '',
      ]);
    }
    return entries;
  };

  beforeEach(() => {
    vi.mocked(execGit).mockClear();
    vi.mocked(execGit).mockResolvedValueOnce({
      stdoutBuffer: Buffer.alloc(0),
      stdout: '',
      stderr: '',
    });
  });

  it(
    'clears helpers and sends the token as a header, never in argv',
    {
      meta: {
        harm: 'secrets',
        catches: 'The access token shows in the list of running processes.',
      },
    },
    async () => {
      const remoteUrl = 'https://example.invalid/repo.git';
      await gitPushNonInteractive({
        cwd: '.',
        remoteUrl,
        accessToken: 'tok/en@special',
        force: true,
        timeout: 1,
      });
      expect(lastArgs()).toEqual([
        ...GIT_BASE_ARGS,
        ...buildGitNetworkArgs(true),
        'push',
        '--force',
        remoteUrl,
        'HEAD',
      ]);
      expect(lastConfig()).toContainEqual([
        `http.${remoteUrl}.extraHeader`,
        buildAuthHeader('tok/en@special'),
      ]);
      expect(lastArgs().join(' ')).not.toContain('tok');
    },
  );

  it(
    'keeps the token out of the error of a failed push',
    {
      meta: {
        harm: 'secrets',
        catches:
          'Git repeats the access token in its error, which goes to the log and the status.',
      },
    },
    async () => {
      const token = 'tok/en@special';
      const forms = [token, encodeURIComponent(token), buildAuthHeader(token)];
      const text = `fatal: ${forms.join(' ')}`;
      vi.mocked(execGit)
        .mockReset()
        .mockRejectedValueOnce(
          Object.assign(new Error(text), { stderr: text, cmd: text }),
        );
      const error: unknown = await gitPushNonInteractive({
        cwd: '.',
        remoteUrl: 'https://example.invalid/repo.git',
        accessToken: token,
        timeout: 1,
      }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(Error);
      const seen = inspect(error);
      expect(seen).toContain('fatal: ');
      for (const secret of [
        token,
        'tok%2Fen',
        buildAuthHeader(token).slice(-12),
      ]) {
        expect(seen).not.toContain(secret);
      }
    },
  );
});
