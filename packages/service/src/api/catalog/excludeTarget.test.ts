import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { makeVcsApiCoordinator } from '../../test/vcsHandlers';
import { normalizeSlashes } from '../../util/normalizeSlashes';
import type { VcsCoordinator } from '../../vcs/VcsCoordinator';
import { resolveExcludeTarget } from './excludeTarget';

let root: string;
let coordinator: VcsCoordinator;

beforeAll(async () => {
  root = normalizeSlashes(
    resolve(await mkdtemp(join(tmpdir(), 'exclude-target-'))),
  );
  coordinator = makeVcsApiCoordinator(root);
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

/** The body with `{root}` in its glob replaced by the temp root. */
const fill = (body: { glob: string; root?: string }) => ({
  ...body,
  glob: body.glob.split('{root}').join(root),
});

/** The error a body is refused with. */
const refusal = (body: { glob: string; root?: string }) => {
  try {
    resolveExcludeTarget(coordinator, fill(body));
  } catch (error) {
    return error as { statusCode: number; code: string; message: string };
  }
  throw new Error('not refused');
};

describe('resolveExcludeTarget', () => {
  it.each(['*', '**', '**/*', '*/**', '/', '/**'])(
    'refuses the whole-root pattern %j with 400, with or without root (D140)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A pattern such as **/* takes a whole folder out of version control.',
      },
    },
    (glob) => {
      for (const body of [{ glob }, { glob, root }]) {
        expect(refusal(body)).toMatchObject({
          statusCode: 400,
          message:
            'The exclude glob is refused: The glob matches the whole root',
        });
      }
    },
  );
});
