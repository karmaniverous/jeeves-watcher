import { rm } from 'node:fs/promises';

import type { FastifyRequest } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { stub } from '../../test/stub';
import { makeVcsApiCoordinator, makeVcsApiRoot } from '../../test/vcsHandlers';
import type { VcsCoordinator } from '../../vcs/VcsCoordinator';
import { createCatalogVcsShowHandler } from './vcsShowHandler';

type Input = Parameters<ReturnType<typeof createCatalogVcsShowHandler>>[0];

function input(query: Input['query']): Input {
  return stub({ params: {}, query });
}

function request(method: string, url: string): FastifyRequest {
  return stub({ method, url });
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
