import { rm } from 'node:fs/promises';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { makeVcsApiCoordinator, makeVcsApiRoot } from '../../test/vcsHandlers';
import type { VcsCoordinator } from '../../vcs/VcsCoordinator';
import { createCatalogVcsShowHandler } from './vcsShowHandler';

function input(query: Record<string, string>) {
  return { params: {}, query, body: {} } as never;
}

function request(method: string, url: string) {
  return { method, url } as never;
}

describe('createCatalogVcsShowHandler', () => {
  let rootA: string;
  let coordinator: VcsCoordinator;

  beforeEach(async () => {
    rootA = await makeVcsApiRoot();
    coordinator = makeVcsApiCoordinator(rootA);
  });

  afterEach(async () => {
    await rm(rootA, { recursive: true, force: true });
  });

  it(
    'throws 404 WATCHER_NOT_FOUND for a path outside any root',
    {
      meta: {
        harm: 'access',
        catches: 'The history of a repository that is not watched can be read.',
      },
    },
    async () => {
      const handler = createCatalogVcsShowHandler({ coordinator });

      await expect(
        handler(
          input({ path: '/nonexistent/file.txt', commit: 'HEAD' }),
          request('GET', '/vcs/show'),
        ),
      ).rejects.toMatchObject({
        statusCode: 404,
        code: 'WATCHER_NOT_FOUND',
        message: 'No version-controlled watch root matches the path or glob.',
      });
    },
  );
});
