import { load as jsYamlLoad } from 'js-yaml';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { outcome, readGolden } from './__fixtures__/frontmatterGolden';
import { parseFrontmatter } from './frontmatter';

/**
 * The block as the extractor hands it over: the text between the fences.
 * With CRLF line breaks, the last line keeps its `\r` (the closing fence's
 * `\n` ends the block).
 */
function asExtracted(lines: string[], eol: '\n' | '\r\n'): string {
  const body = lines.join(eol);
  return eol === '\r\n' && lines.length > 0 ? `${body}\r` : body;
}

const golden = readGolden();
const stderrWrite = vi.spyOn(process.stderr, 'write');
const emitWarning = vi.spyOn(process, 'emitWarning');

beforeAll(() => {
  stderrWrite.mockClear();
  emitWarning.mockClear();
});

afterAll(() => {
  stderrWrite.mockRestore();
  emitWarning.mockRestore();
});

describe('front-matter golden sample (js-yaml vs yaml)', () => {
  describe.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
  ] as const)('%s line breaks', (_, eol) => {
    it(
      'parses every block as expected',
      {
        meta: {
          harm: 'broken-upgrade',
          catches:
            'After an update the front matter of existing files reads differently, so rules no longer match them.',
        },
      },
      () => {
        for (const { id, expect: expectation, lines } of golden) {
          const src = asExtracted(lines, eol);
          const before = outcome(() => jsYamlLoad(src));
          const after = outcome(() => parseFrontmatter(src));
          const same = expectation === 'same';
          // `same`: js-yaml's value; otherwise `yaml` refuses the block.
          expect
            .soft({ id, jsYaml: before.ok, yaml: same ? after : after.ok })
            .toStrictEqual({
              id,
              jsYaml: expectation !== 'both-fail',
              yaml: same ? before : false,
            });
        }
      },
    );
  });
});
