/**
 * @module api/catalog/configValidateHandler.scope.test
 * `config/validate` test paths stay inside the running watch scope (#330): a path outside it or in `watch.ignored` is not read, the request's own `config` cannot widen it, and `$.lib.fetchSiblings` in a candidate rule reads only watched files within the candidate's ceiling.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  dir,
  file,
  preview,
  removeDir,
} from '../../test/configValidatePreview';

afterAll(removeDir);

describe('config/validate test paths stay in the running watch scope (#330)', () => {
  it("reads siblings only inside the running scope and the candidate's ceiling", async () => {
    const posix = (path: string) => path.replace(/\\/g, '/');
    mkdirSync(join(dir, 'secret'));
    file('secret/a.env', 'TOKEN=a');
    file('secret/b.env', 'TOKEN=hunter2');
    mkdirSync(join(dir, 'scoped'));
    file('scoped/a.env', 'anchor');
    file('scoped/b.env', 'small');
    file('scoped/c.env', 'x'.repeat(200));
    const target = file('scoped/target.json', '{"kind":"note"}');
    // The candidate's rule points fetchSiblings anywhere it likes.
    const siblingsOf = (path: string) => ({
      maps: {
        firstSegment: {
          map: {
            siblings: {
              $: {
                method: '$.lib.fetchSiblings',
                params: [path, { before: 0, after: 5 }],
              },
            },
          },
        },
      },
      processing: { maxFileBytes: 100 },
    });
    const scope = { paths: [`${posix(dir)}/scoped/**`] };
    const siblings = async (path: string) => {
      const [result] = (await preview(
        [target],
        undefined,
        scope,
        siblingsOf(path),
      )) as [{ metadata: { siblings?: unknown } }];
      return result.metadata.siblings;
    };

    expect(await siblings(join(dir, 'secret', 'a.env'))).toEqual([]);
    // In scope: after the anchor, b.env is read; c.env is over the ceiling.
    expect(await siblings(join(dir, 'scoped', 'a.env'))).toEqual(['small']);
  });

  it('does not read a path outside the watch scope', async () => {
    const outside = file('outside.json', '{"kind":"note","title":"secret"}');
    const ignored = file('ignored.json', '{"kind":"note","title":"secret"}');
    const watched = file('watched.json', '{"kind":"note"}');
    expect(
      await preview([outside, ignored, watched], undefined, {
        paths: [`${dir.replace(/\\/g, '/')}/{watched,ignored}.json`],
        ignored: ['**/ignored.json'],
      }),
    ).toEqual([
      {
        path: outside,
        matchedRules: [],
        metadata: {},
        error: 'Path not watched',
      },
      {
        path: ignored,
        matchedRules: [],
        metadata: {},
        error: 'Path not watched',
      },
      expect.objectContaining({ path: watched, matchedRules: ['json-note'] }),
    ]);
  });

  it('checks the running watch scope, which the request cannot widen', async () => {
    const outside = file('wide.json', '{"kind":"note","title":"secret"}');
    expect(
      await preview(
        [outside],
        undefined,
        { paths: ['/nowhere/**'] },
        { watch: { paths: ['**/*', '/**'] } },
      ),
    ).toEqual([
      {
        path: outside,
        matchedRules: [],
        metadata: {},
        error: 'Path not watched',
      },
    ]);
  });
});
