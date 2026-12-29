/**
 * @module test/vcsHandlers
 * Shared fixtures for VCS API handler tests (api/catalog/vcs*.test.ts):
 * a real git repo + VcsCoordinator with one initial commit ("hello.txt"
 * containing "hello world"), and a Fastify app serving every `/vcs/*` catalog
 * entry over that coordinator.
 */

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import Fastify, { type FastifyInstance } from 'fastify';
import pino from 'pino';

import { createVcsCatalogHandlers } from '../api/catalog';
import type { CatalogVcsDeps } from '../api/catalog/vcsDeps';
import type { JeevesWatcherConfig } from '../config/types';
import { normalizeSlashes } from '../util/normalizeSlashes';
import { initRepo } from '../vcs/vcsBootstrap';
import { VcsCoordinator } from '../vcs/VcsCoordinator';
import { registerCatalogEntries } from './catalogRoutes';
import { execFileAsync } from './git';
import { stub } from './stub';

export const silentLogger = pino({ level: 'silent' });

/**
 * Create a temp git repo with an initial commit ("hello.txt" containing
 * "hello world") for VCS API handler tests.
 */
export async function makeVcsApiRoot(): Promise<string> {
  const root = normalizeSlashes(
    resolve(await mkdtemp(join(tmpdir(), 'vcs-api-a-'))),
  );

  await initRepo(root);
  await execFileAsync('git', ['config', 'user.email', 'test@test.com'], {
    cwd: root,
  });
  await execFileAsync('git', ['config', 'user.name', 'Test'], {
    cwd: root,
  });

  // Create initial commit
  await writeFile(join(root, 'hello.txt'), 'hello world', 'utf8');
  await execFileAsync('git', ['add', '.'], { cwd: root });
  await execFileAsync('git', ['commit', '-m', 'initial commit'], {
    cwd: root,
  });
  return root;
}

/**
 * A Fastify app serving every `/vcs/*` catalog entry (catalog request and
 * strict response validation) over `coordinator`. Close it after the test.
 *
 * @param coordinator - The VCS coordinator.
 * @param options - Other handler dependencies (e.g. `lockWaitMs`).
 * @returns The ready app.
 */
export async function serveVcsCatalog(
  coordinator: VcsCoordinator,
  options: Partial<Omit<CatalogVcsDeps, 'coordinator'>> = {},
): Promise<FastifyInstance> {
  const app = Fastify({ logger: false });
  await registerCatalogEntries(
    app,
    createVcsCatalogHandlers({ coordinator, logger: silentLogger, ...options }),
  );
  await app.ready();
  return app;
}

/** Build a VcsCoordinator watching `root` with default VCS config. */
export function makeVcsApiCoordinator(root: string): VcsCoordinator {
  const config = stub<JeevesWatcherConfig>({
    vcs: stub({ enabled: true, commitThrottleMs: 60000, maxBatchSize: 1000 }),
    watch: { paths: [root], ignored: [] },
  });
  return new VcsCoordinator(config, silentLogger);
}
