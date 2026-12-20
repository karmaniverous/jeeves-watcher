/**
 * @module test/configValidatePreview
 * Fixtures for the `config/validate` test-path preview tests (#330): rules matching on JSON and front matter through a global schema and a named map, a running config, and a `preview` call returning `testResults`. Writes files to a temporary directory.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { expect } from 'vitest';

import { createCatalogConfigValidateHandler } from '../api/catalog/configValidateHandler';
import type { JeevesWatcherConfig } from '../config/types';

/** A rule matching on content and setting a field from it. */
export const contentRule = (name: string, source: 'json' | 'frontmatter') => ({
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

/** A named map (in its described form), resolved only with indexing's rule options. */
export const MAPS = {
  firstSegment: {
    description: 'The first segment of the file path.',
    map: {
      segment: {
        $: [
          { method: '$.lib.split', params: ['$.input.file.path', '/'] },
          { method: '$.lib.slice', params: ['$[0]', 0, 1] },
          { method: '$.lib.join', params: ['$[0]', ''] },
        ],
      },
      // Reads the neighbouring files only with indexing's extractText.
      siblings: {
        $: { method: '$.lib.fetchSiblings', params: ['$.input.file.path'] },
      },
    },
  },
};

export const SCHEMAS = {
  stamped: {
    type: 'object',
    properties: { stamp: { type: 'string', set: 'note' } },
  },
};

export const RULES = [
  contentRule('json-note', 'json'),
  contentRule('md-note', 'frontmatter'),
];

/** The running config: these rules, maps and schemas. */
export const runningConfig = (
  processing: Record<string, unknown> = {},
  watch: Record<string, unknown> = { paths: ['**/*'] },
): JeevesWatcherConfig =>
  ({
    watch,
    embedding: { provider: 'mock', model: 'test', dimensions: 3 },
    vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
    inferenceRules: RULES,
    schemas: SCHEMAS,
    maps: MAPS,
    processing,
  }) as unknown as JeevesWatcherConfig;

export const logger = pino({ level: 'silent' });

/** Validate with these test paths (and a submitted candidate); the test results. */
export async function preview(
  testPaths: string[],
  processing?: Record<string, unknown>,
  watch?: Record<string, unknown>,
  candidate?: Record<string, unknown>,
  running: Record<string, unknown> = {},
) {
  const config = {
    ...runningConfig(processing, watch),
    ...running,
  } as JeevesWatcherConfig;
  const result = await createCatalogConfigValidateHandler({
    getConfig: () => config,
    logger,
    configDir: process.cwd(),
  })(
    { params: {}, query: {}, body: { testPaths, config: candidate } },
    {} as never,
  );
  expect(result.status).toBe(200);
  return (result.body as { testResults?: unknown[] }).testResults;
}

/** A temporary directory for the test files (call {@link removeDir} after). */
export const dir = mkdtempSync(join(tmpdir(), 'jw-cv-preview-'));

/** Remove the temporary directory. */
export const removeDir = (): void => {
  rmSync(dir, { recursive: true, force: true });
};
export const file = (name: string, content: string): string => {
  const path = join(dir, name);
  writeFileSync(path, content, 'utf8');
  return path;
};
