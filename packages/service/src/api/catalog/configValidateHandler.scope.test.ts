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
  it(
    'reads siblings only inside the running scope, as regular files within both ceilings',
    {
      meta: {
        harm: 'access',
        catches:
          'A rule sent for validation reads the files next to a test path although they are outside the watched folders.',
      },
    },
    async () => {
      const posix = (path: string) => path.replace(/\\/g, '/');
      mkdirSync(join(dir, 'secret'));
      file('secret/a.env', 'TOKEN=a');
      file('secret/b.env', 'TOKEN=hunter2');
      mkdirSync(join(dir, 'scoped'));
      file('scoped/a.env', 'anchor');
      file('scoped/b.env', 'small');
      file('scoped/c.env', 'y'.repeat(100));
      file('scoped/d.env', 'x'.repeat(200));
      const target = file('scoped/target.json', '{"kind":"note"}');
      // The candidate's rule points fetchSiblings anywhere it likes.
      const siblingsOf = (path: string, maxFileBytes: number) => ({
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
        processing: { maxFileBytes },
      });
      const scope = { paths: [`${posix(dir)}/scoped/**`] };
      const siblings = async (
        path: string,
        candidateBytes = 100,
        running?: Record<string, unknown>,
      ) => {
        const [result] = (await preview(
          [target],
          running,
          scope,
          siblingsOf(path, candidateBytes),
        )) as [{ metadata: { siblings?: unknown } }];
        return result.metadata.siblings;
      };

      const anchor = join(dir, 'scoped', 'a.env');
      expect(await siblings(join(dir, 'secret', 'a.env'))).toEqual([]);
      // In scope: c.env is exactly at the candidate's ceiling, d.env over it.
      expect(await siblings(anchor)).toEqual(['small', 'y'.repeat(100)]);
      // The request cannot lift the running ceiling for siblings.
      expect(await siblings(anchor, 1_000_000, { maxFileBytes: 50 })).toEqual([
        'small',
      ]);
    },
  );

  it(
    'does not read a path outside the watch scope',
    {
      meta: {
        harm: 'access',
        catches:
          'A test path sent for validation shows a file outside the watched folders.',
      },
    },
    async () => {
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
    },
  );

  it(
    'checks the running watch scope, which the request cannot widen',
    {
      meta: {
        harm: 'access',
        catches:
          'A request widens the watched folders in the config it sends and so reads any file on the machine.',
      },
    },
    async () => {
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
    },
  );
});
