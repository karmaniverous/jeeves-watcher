import Fastify from 'fastify';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { registerCatalogEntries } from '../../test/catalogRoutes';
import { stub } from '../../test/stub';
import { type CatalogWalkDeps, createCatalogWalkHandler } from './walkHandler';

interface WalkBody {
  paths: string[];
  matchedCount: number;
  scannedRoots: string[];
}

/** Serve the route with `deps`; returns a function posting a body. */
async function serve(deps: CatalogWalkDeps) {
  const app = Fastify({ logger: false });
  await registerCatalogEntries(app, { walk: createCatalogWalkHandler(deps) });
  return async (payload: object) => {
    const res = await app.inject({ method: 'POST', url: '/walk', payload });
    return { status: res.statusCode, body: res.json<WalkBody>() };
  };
}

describe('POST /walk', () => {
  const mockWatcher = {
    getWatchedFiles: vi.fn(),
    isReady: true,
  };

  beforeEach(() => {
    mockWatcher.getWatchedFiles.mockReset();
    mockWatcher.isReady = true;
  });

  const makeDeps = (): CatalogWalkDeps => ({
    getWatchPaths: () => ['c:/data/**/*.md', 'c:/config/**/*.json'],
    getFileSystemWatcher: () => stub(mockWatcher),
    logger: stub({
      debug: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      info: vi.fn(),
    }),
  });

  it(
    'uses the current watcher instance from the getter (survives rebuild)',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'After a config reload the walk lists the files of the old settings.',
      },
    },
    async () => {
      const oldWatcher = {
        getWatchedFiles: vi.fn().mockReturnValue([]),
        isReady: true,
      };
      const newWatcher = {
        getWatchedFiles: vi
          .fn()
          .mockReturnValue([
            'c:/data/foo/.meta/meta.json',
            'c:/data/baz/.meta/meta.json',
          ]),
        isReady: true,
      };
      const getFileSystemWatcher = vi
        .fn()
        .mockReturnValueOnce(oldWatcher)
        .mockReturnValue(newWatcher);
      const walk = await serve({
        ...makeDeps(),
        getFileSystemWatcher: stub(getFileSystemWatcher),
      });
      const globs = { globs: ['**/.meta/meta.json'] };

      expect((await walk(globs)).body.matchedCount).toBe(0);
      expect((await walk(globs)).body.matchedCount).toBe(2);
    },
  );

  it(
    'returns 503 WATCHER_SCAN_IN_PROGRESS while the initial scan runs',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A walk during the first scan returns part of the files as if it were all of them.',
      },
    },
    async () => {
      mockWatcher.isReady = false;
      const walk = await serve(makeDeps());

      const { status, body } = await walk({ globs: ['**/*.md'] });

      expect(status).toBe(503);
      expect(body).toEqual({
        statusCode: 503,
        code: 'WATCHER_SCAN_IN_PROGRESS',
        error: 'Service Unavailable',
        message:
          'The initial filesystem scan is still running; retry when it finishes.',
      });
    },
  );
});
