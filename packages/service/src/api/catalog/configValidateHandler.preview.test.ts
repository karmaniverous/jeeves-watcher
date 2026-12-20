/**
 * @module api/catalog/configValidateHandler.preview.test
 * `config/validate` test paths read the file as indexing does (#330): a JSON file and a Markdown file with front matter preview the same matched rules and metadata as `buildMergedMetadata` with indexing's rule options (a global schema reference resolves), and an oversized file, a failed extraction and a missing file each say why.
 */

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { createProcessorConfig } from '../../app/initialization';
import { buildMergedMetadata } from '../../processor/buildMetadata';
import { fileRuleOptions } from '../../processor/resolvers/ruleOptions';
import { compileRules } from '../../rules/compile';
import {
  dir,
  file,
  logger,
  preview,
  removeDir,
  RULES,
  runningConfig,
} from '../../test/configValidatePreview';

afterAll(removeDir);

describe('config/validate test paths (#330)', () => {
  it.each([
    [
      'a JSON file',
      'a.json',
      '{"kind":"note","title":"From JSON"}',
      'json-note',
    ],
    [
      'a Markdown file with front matter',
      'b.md',
      '---\nkind: note\ntitle: From front matter\n---\n# Body\n',
      'md-note',
    ],
  ])('%s previews as it indexes', async (_, name, content, rule) => {
    const path = file(name, content);
    const indexed = await buildMergedMetadata({
      filePath: path,
      compiledRules: compileRules(RULES as never),
      // Indexing's own wiring (FileResolver), so the two cannot agree by
      // construction.
      ruleOptions: fileRuleOptions({
        config: createProcessorConfig(
          runningConfig(),
          process.cwd(),
          undefined,
        ),
        logger,
      }),
    });
    expect(indexed.matchedRules).toEqual([rule]);

    expect(await preview([path])).toEqual([
      {
        path,
        matchedRules: indexed.matchedRules,
        metadata: indexed.inferred,
      },
    ]);
    expect(indexed.inferred).toEqual({
      stamp: 'note',
      segment: expect.any(String) as unknown,
      siblings: expect.any(Array) as unknown,
      title: expect.stringMatching(/^From /) as unknown,
    });
  });

  it('reports an oversized file, a failed extraction, a directory and a missing file', async () => {
    const big = file(
      'big.json',
      `{"kind":"note","title":"${'x'.repeat(100)}"}`,
    );
    const fits = file('fits.json', '{"kind":"note"}');
    const broken = file('broken.json', '{bad');
    const missing = join(dir, 'missing.json');
    const folder = join(dir, 'folder.json');
    mkdirSync(folder);
    const failed = (path: string, error: string) => ({
      path,
      matchedRules: [],
      metadata: {},
      error,
    });

    expect(
      await preview([big, fits, broken, missing], {
        maxFileBytes: 50,
      }),
    ).toEqual([
      failed(big, 'File too large'),
      expect.objectContaining({ path: fits, matchedRules: ['json-note'] }),
      failed(broken, 'Extraction failed'),
      failed(missing, 'File not found'),
    ]);
    // A directory (larger than the 50-byte ceiling above) fails to extract.
    expect(await preview([folder])).toEqual([
      failed(folder, 'Extraction failed'),
    ]);
  });

  it('reads sibling files for fetchSiblings, as indexing does', async () => {
    mkdirSync(join(dir, 'thread'));
    file('thread/1.json', '{"kind":"note","title":"first"}');
    const second = file('thread/2.json', '{"kind":"note","title":"second"}');
    expect(await preview([second])).toEqual([
      expect.objectContaining({
        metadata: expect.objectContaining({
          siblings: [expect.stringContaining('first')],
        }) as unknown,
      }),
    ]);
  });

  it("applies the candidate's schemas, not the running ones", async () => {
    const path = file('candidate.json', '{"kind":"note","title":"T"}');
    const candidate = {
      schemas: {
        stamped: {
          type: 'object',
          properties: { stamp: { type: 'string', set: 'candidate' } },
        },
      },
    };
    expect(await preview([path], undefined, undefined, candidate)).toEqual([
      expect.objectContaining({
        metadata: expect.objectContaining({ stamp: 'candidate' }) as unknown,
      }),
    ]);
  });

  it('allows a file exactly at the ceiling', async () => {
    const exact = file('exact.json', '{"kind":"note"}');
    expect(await preview([exact], { maxFileBytes: 15 })).toEqual([
      expect.objectContaining({ matchedRules: ['json-note'] }),
    ]);
  });
});
