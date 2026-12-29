import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  makeVcsApiCoordinator,
  makeVcsApiRoot,
  serveVcsCatalog,
} from '../../test/vcsHandlers';
import { git } from '../../test/vcsRepo';

let root: string;
let app: FastifyInstance;

const g = async (...args: string[]) => (await git(root, ...args)).trim();
const tracked = async () =>
  (await g('ls-files')).split('\n').filter(Boolean).sort();

/** Commit `count` files under `bulk/`. */
async function seedBulk(count: number): Promise<void> {
  await mkdir(join(root, 'bulk'), { recursive: true });
  for (let i = 0; i < count; i++) {
    await writeFile(join(root, 'bulk', `f${String(i)}.dat`), 'x', 'utf8');
  }
  await g('add', '-A');
  await g('commit', '-q', '-m', 'seed');
}

const exclude = (payload: Record<string, unknown>) =>
  app.inject({
    method: 'POST',
    url: '/vcs/exclude',
    payload: { glob: root + '/bulk/*.dat', ...payload },
  });

/** HEAD, the exclude file and the index, to prove a call wrote nothing. */
async function snapshot() {
  return {
    head: await g('rev-parse', 'HEAD'),
    exclude: await readFile(join(root, '.git', 'info', 'exclude'), 'utf8'),
    tracked: await tracked(),
  };
}

const REFUSED = {
  statusCode: 428,
  code: 'WATCHER_CONFIRMATION_REQUIRED',
  error: 'Precondition Required',
  message:
    'Nothing was excluded: 101 files would be untracked. Ask the user, then repeat with userConfirmed: true.',
};

beforeEach(async () => {
  root = await makeVcsApiRoot();
  app = await serveVcsCatalog(makeVcsApiCoordinator(root));
});

afterEach(async () => {
  await app.close();
  await rm(root, { recursive: true, force: true });
});

describe('POST /vcs/exclude untrack threshold', () => {
  it.each([
    ['no confirmation', {}],
    ["an old caller's confirm: true", { confirm: true }],
    ['userConfirmed: false', { userConfirmed: false }],
  ])(
    'past 100 files with %s: 428, nothing written (#320)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A broad pattern takes more than 100 files out of version control without anyone confirming it.',
      },
    },
    async (_name, payload) => {
      await seedBulk(101);
      const before = await snapshot();

      const res = await exclude(payload);

      expect(res.statusCode).toBe(428);
      expect(res.json()).toEqual(REFUSED);
      expect(await snapshot()).toEqual(before);
    },
  );

  it.each([
    ['under the threshold', 3, {}],
    ['past the threshold', 101, {}],
    ['with userConfirmed too (dryRun wins)', 101, { userConfirmed: true }],
  ])(
    'dryRun %s answers the count and writes nothing',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'A dry run of an exclusion changes the repository.',
      },
    },
    async (_name, count, payload) => {
      await seedBulk(count);
      const before = await snapshot();

      const res = await exclude({ dryRun: true, ...payload });

      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ dryRun: true, untracked: count });
      expect(await snapshot()).toEqual(before);
    },
  );
});
