/**
 * @module api/catalog/configValidateHandler.preview.test
 * `config/validate` test paths read the file as indexing does (#330): a JSON file and a Markdown file with front matter preview the same matched rules and metadata as `buildMergedMetadata` with indexing's rule options (a global schema reference resolves), and an unwatched path, an oversized file, a failed extraction and a missing file each say why.
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterAll, describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../../config/types';
import { buildMergedMetadata } from '../../processor/buildMetadata';
import { compileRules } from '../../rules/compile';
import { createCatalogConfigValidateHandler } from './configValidateHandler';

/** A rule matching on content and setting a field from it. */
const contentRule = (name: string, source: 'json' | 'frontmatter') => ({
  name,
  description: `${source} content`,
  match: {
    type: 'object',
    properties: {
      [source]: {
        type: 'object',
        properties: { kind: { type: 'string', const: 'note' } },
        required: ['kind'],
      },
    },
    required: [source],
  },
  schema: [
    // A global schema, resolved only with indexing's rule options.
    'stamped',
    {
      type: 'object',
      properties: {
        title: { type: 'string', set: `{{${source}.title}}` },
      },
    },
  ],
  map: 'firstSegment',
});

/** A named map, resolved only with indexing's rule options. */
const MAPS = {
  firstSegment: {
    segment: {
      $: [
        { method: '$.lib.split', params: ['$.input.file.path', '/'] },
        { method: '$.lib.slice', params: ['$[0]', 0, 1] },
        { method: '$.lib.join', params: ['$[0]', ''] },
      ],
    },
  },
};

const SCHEMAS = {
  stamped: {
    type: 'object',
    properties: { stamp: { type: 'string', set: 'note' } },
  },
};

const RULES = [
  contentRule('json-note', 'json'),
  contentRule('md-note', 'frontmatter'),
];

/** Validate with these rules and test paths; the test results. */
async function preview(
  testPaths: string[],
  processing: Record<string, unknown> = {},
  watch: Record<string, unknown> = { paths: ['**/*'] },
) {
  const config = {
    watch,
    embedding: { provider: 'mock', model: 'test', dimensions: 3 },
    vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
    inferenceRules: RULES,
    schemas: SCHEMAS,
    maps: MAPS,
    processing,
  };
  const result = await createCatalogConfigValidateHandler({
    getConfig: () => config as unknown as JeevesWatcherConfig,
    logger: pino({ level: 'silent' }),
    configDir: process.cwd(),
  })({ params: {}, query: {}, body: { testPaths } }, {} as never);
  expect(result.status).toBe(200);
  return (result.body as { testResults?: unknown[] }).testResults;
}

const dir = mkdtempSync(join(tmpdir(), 'jw-cv-preview-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
const file = (name: string, content: string): string => {
  const path = join(dir, name);
  writeFileSync(path, content, 'utf8');
  return path;
};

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
      ruleOptions: { globalSchemas: SCHEMAS as never, namedMaps: MAPS },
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

  it('allows a file exactly at the ceiling', async () => {
    const exact = file('exact.json', '{"kind":"note"}');
    expect(await preview([exact], { maxFileBytes: 15 })).toEqual([
      expect.objectContaining({ matchedRules: ['json-note'] }),
    ]);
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
});
