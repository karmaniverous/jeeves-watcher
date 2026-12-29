/**
 * @module test/configValidatePreview
 * Fixtures for the `config/validate` test-path preview tests (#330): rules matching on JSON and front matter through a global schema and a named map, a running config, a `validate` call returning the response body and a `preview` call returning its `testResults`. Writes files to a temporary directory.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { ValidateConfigResponse } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { expect } from 'vitest';

import { createCatalogConfigValidateHandler } from '../api/catalog/configValidateHandler';
import type { JeevesWatcherConfig } from '../config/types';
import { stub } from './stub';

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
      type: 'object' as const,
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
    type: 'object' as const,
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
  stub<JeevesWatcherConfig>({
    watch: stub(watch),
    embedding: { provider: 'mock', model: 'test', dimensions: 3 },
    vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
    inferenceRules: RULES,
    schemas: SCHEMAS,
    maps: MAPS,
    processing,
  });

export const logger = pino({ level: 'silent' });

/** The parts of the `POST /config/validate` body these tests read. */
export type ValidateBody = Pick<
  ValidateConfigResponse,
  'testResults' | 'warnings'
>;

/** Validate with these test paths (and a submitted candidate, over a running config with these overrides); the body. */
export async function validate(
  testPaths: string[],
  processing?: Record<string, unknown>,
  watch?: Record<string, unknown>,
  candidate?: Record<string, unknown>,
  running: Record<string, unknown> = {},
): Promise<ValidateBody> {
  const config = stub<JeevesWatcherConfig>({
    ...runningConfig(processing, watch),
    ...running,
  });
  const result = await createCatalogConfigValidateHandler({
    getConfig: () => config,
    logger,
    configDir: process.cwd(),
  })(
    { params: {}, query: {}, body: { testPaths, config: candidate } },
    stub({}),
  );
  expect(result.status).toBe(200);
  return result.body as ValidateBody;
}

/** Validate with these test paths (see {@link validate}); the test results. */
export const preview = async (
  ...args: Parameters<typeof validate>
): Promise<unknown[] | undefined> => (await validate(...args)).testResults;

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
