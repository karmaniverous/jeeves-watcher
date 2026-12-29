/**
 * @module app/startup.vcs.test
 * That the running app records a changed file in version control: the real watcher over a real git repository, without a Qdrant or an API server.
 */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createTestConfig } from '../test/helpers';
import { stub } from '../test/stub';
import { git, makeTempRepo, makeVcsConfig } from '../test/vcsRepo';
import { eventually } from '../test/waitFor';
import { JeevesWatcher } from './index';

let root: string;
let stateDir: string;
let app: JeevesWatcher | undefined;

beforeEach(async () => {
  root = await makeTempRepo('jeeves-watcher-app-vcs-');
  stateDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-app-state-'));
});

afterEach(async () => {
  await app?.stop();
  for (const dir of [root, stateDir]) {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
});

it(
  'commits a file that is added while it runs',
  {
    meta: {
      harm: 'silent-failure',
      catches:
        'Version control is on, but the service passes no changes to it, so the history stays empty.',
    },
  },
  async () => {
    const base = createTestConfig();
    app = new JeevesWatcher(
      {
        ...base,
        stateDir,
        watch: {
          ...base.watch,
          changeSource: 'chokidar',
          indexCheckOnStart: false,
          paths: [join(root, '**/*')],
        },
        vcs: makeVcsConfig({ commitThrottleMs: 50 }),
      },
      undefined,
      stub({ name: 'watcher' }),
      {
        createVectorStoreClient: () =>
          stub({
            ensureCollection: vi.fn().mockResolvedValue(undefined),
            ensureTextIndex: vi.fn().mockResolvedValue(undefined),
          }),
        createDocumentProcessor: () =>
          stub({
            processFile: vi.fn().mockResolvedValue(undefined),
            sourceOperations: () => stub({ process: vi.fn() }),
          }),
        createApiServer: () =>
          stub({
            listen: vi.fn().mockResolvedValue(''),
            close: vi.fn().mockResolvedValue(undefined),
          }),
      },
    );
    await app.start();
    await writeFile(join(root, 'new.md'), 'text');
    await eventually(async () => {
      const files = await git(root, 'log', '--name-only', '--format=');
      expect(files.split('\n')).toContain('new.md');
    });
  },
);
