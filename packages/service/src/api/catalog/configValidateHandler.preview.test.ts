/**
 * @module api/catalog/configValidateHandler.preview.test
 * `config/validate` test paths read the file as indexing does (#330): a JSON file and a Markdown file with front matter preview the same matched rules and metadata as `buildMergedMetadata`, and an oversized file, a failed extraction and a missing file each say why.
 */

import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { describe, expect, it } from 'vitest';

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
    {
      type: 'object',
      properties: {
        title: { type: 'string', set: `{{${source}.title}}` },
      },
    },
  ],
});

const RULES = [
  contentRule('json-note', 'json'),
  contentRule('md-note', 'frontmatter'),
];

/** Validate with these rules and test paths; the test results. */
async function preview(
  testPaths: string[],
  processing: Record<string, unknown> = {},
) {
  const config = {
    watch: { paths: ['**/*'] },
    embedding: { provider: 'mock', model: 'test', dimensions: 3 },
    vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
    inferenceRules: RULES,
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
    });
    expect(indexed.matchedRules).toEqual([rule]);

    expect(await preview([path])).toEqual([
      {
        path,
        matchedRules: indexed.matchedRules,
        metadata: indexed.inferred,
      },
    ]);
    expect(indexed.inferred.title).toMatch(/^From /);
  });

  it('reports an oversized file, a failed extraction and a missing file', async () => {
    const big = file(
      'big.json',
      `{"kind":"note","title":"${'x'.repeat(100)}"}`,
    );
    const fits = file('fits.json', '{"kind":"note"}');
    const broken = file('broken.json', '{bad');
    const missing = join(dir, 'missing.json');
    const failed = (path: string, error: string) => ({
      path,
      matchedRules: [],
      metadata: {},
      error,
    });

    expect(
      await preview([big, fits, broken, missing], { maxFileBytes: 50 }),
    ).toEqual([
      failed(big, 'File too large'),
      expect.objectContaining({ path: fits, matchedRules: ['json-note'] }),
      failed(broken, 'Extraction failed'),
      failed(missing, 'File not found'),
    ]);
  });

  it('allows a file exactly at the ceiling', async () => {
    const exact = file('exact.json', '{"kind":"note"}');
    expect(await preview([exact], { maxFileBytes: 15 })).toEqual([
      expect.objectContaining({ matchedRules: ['json-note'] }),
    ]);
  });
});
