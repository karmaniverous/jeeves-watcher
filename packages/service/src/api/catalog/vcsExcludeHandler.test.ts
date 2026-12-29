import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  makeVcsApiCoordinator,
  makeVcsApiRoot,
  serveVcsCatalog,
} from '../../test/vcsHandlers';

describe('POST /vcs/exclude', () => {
  let rootA: string;
  let app: FastifyInstance;
  const excludeFile = () => join(rootA, '.git', 'info', 'exclude');

  beforeEach(async () => {
    rootA = await makeVcsApiRoot();
    await writeFile(excludeFile(), '# git default\n', 'utf8');
    app = await serveVcsCatalog(makeVcsApiCoordinator(rootA));
  });

  afterEach(async () => {
    await app.close();
    await rm(rootA, { recursive: true, force: true });
  });

  const exclude = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/vcs/exclude', payload });

  it(
    'removes a 0.20.0 locality .gitignore line when .git/info/exclude lacks it',
    {
      meta: {
        harm: 'broken-upgrade',
        catches: 'An exclusion made with 0.20.0 can no longer be taken back.',
      },
    },
    async () => {
      await writeFile(join(rootA, '.gitignore'), '*.log\n*.tmp\n', 'utf8');

      const res = await exclude({ glob: rootA + '/*.log', remove: true });

      expect(res.json()).toEqual({
        ok: true,
        file: rootA + '/.gitignore',
        action: 'removed',
        untracked: 0,
      });
      expect(await readFile(join(rootA, '.gitignore'), 'utf8')).toBe('*.tmp\n');
    },
  );
});
