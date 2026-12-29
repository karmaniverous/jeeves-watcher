/**
 * Tests for how git network calls carry and protect an access token (#245).
 *
 * The behavioural tests run real git against a local HTTP server that records
 * the Authorization header and always answers 401, and against a local bare
 * repository. The vitest setup file makes git ignore system and global
 * config and disables every prompt path (see `test/git`), so the machine's
 * real git config is never read or touched. Network calls run from outside
 * the temp dir, with a kill timeout below the suite's test timeout.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { TEST_GIT_TIMEOUT_MS } from '../test/git';
import { createCommit, initTestRepo } from '../test/squashRepo';
import {
  buildAuthHeaderConfig,
  execGitNetwork,
  gitPushNonInteractive,
} from './gitNetwork';

const TOKEN = 'ghp_T0k/en@sp:ec+ial%20&=?#~';

describe('token transport against real git', () => {
  /** Working directory for git network children (never the temp dir). */
  const cwd = tmpdir();
  let dir: string;
  let server: Server;
  let httpUrl: string;
  const seenAuth: (string | undefined)[] = [];

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'git-auth-'));

    server = createServer((req, res) => {
      seenAuth.push(req.headers.authorization);
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="test"' });
      res.end('denied');
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address() as AddressInfo;
    httpUrl = `http://127.0.0.1:${String(port)}/repo.git`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
    await rm(dir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 100,
    });
  });

  it(
    'does not send the header to other URLs',
    {
      meta: {
        harm: 'secrets',
        catches: 'The access token is sent to every address git contacts.',
      },
    },
    async () => {
      seenAuth.length = 0;
      await expect(
        execGitNetwork(['ls-remote', httpUrl], {
          cwd,
          timeout: TEST_GIT_TIMEOUT_MS,
          clearCredentialHelpers: true,
          config: [buildAuthHeaderConfig('https://other.invalid/r.git', TOKEN)],
        }),
      ).rejects.toThrow();
      expect(seenAuth.length).toBeGreaterThan(0);
      expect(seenAuth.every((auth) => auth === undefined)).toBe(true);
    },
  );

  it(
    'does not send the token to an http:// remote',
    {
      meta: {
        harm: 'secrets',
        catches:
          'A push to an http:// remote sends the access token unencrypted.',
      },
    },
    async () => {
      await initTestRepo(dir);
      await createCommit(dir, 'a.txt', 'a');
      seenAuth.length = 0;
      await expect(
        gitPushNonInteractive({
          cwd: dir,
          remoteUrl: httpUrl,
          accessToken: TOKEN,
          timeout: TEST_GIT_TIMEOUT_MS,
        }),
      ).rejects.toThrow();
      expect(seenAuth.length).toBeGreaterThan(0);
      expect(seenAuth.every((auth) => auth === undefined)).toBe(true);
    },
  );
});
