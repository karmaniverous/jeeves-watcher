/**
 * @module api/catalog/configValidateHandler.confine.test
 * `config/validate` test paths read a candidate's `.json` rule-map file or file-based global schema only when the running config names the same file, however either spells its path, and warn the caller of each file not read (#330).
 */

import { relative } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  contentRule,
  file,
  removeDir,
  SCHEMAS,
  validate,
} from '../../test/configValidatePreview';

afterAll(removeDir);

/** The metadata a target file previews with, and the warnings, under this candidate and running config. */
async function previewOf(
  candidate: Record<string, unknown>,
  running?: Record<string, unknown>,
) {
  const target = file('confined.json', '{"kind":"note"}');
  const body = await validate(
    [target],
    undefined,
    undefined,
    candidate,
    running,
  );
  const [result] = body.testResults ?? [];
  return { metadata: result.metadata, warnings: body.warnings ?? [] };
}

/** The json rule with this map. */
const withMap = (map: string) => [{ ...contentRule('json-note', 'json'), map }];

/** A path as a config entry writes it: relative to the config directory. */
const asWritten = (path: string) => relative(process.cwd(), path);

describe('config/validate reads only the files the running config names (#330)', () => {
  it('reads a rule map file only when a running rule already uses it', async () => {
    const creds = file('creds.json', '{"apiKey":"hunter2"}');
    const refused = await previewOf({ inferenceRules: withMap(creds) });
    expect(refused.metadata).not.toHaveProperty('apiKey');
    expect(refused.warnings).toEqual([
      {
        path: 'inferenceRules[json-note].map',
        message: expect.stringContaining('skips this rule') as unknown,
      },
    ]);

    for (const [candidate, running] of [
      [creds, creds],
      [creds, asWritten(creds)],
      [asWritten(creds), creds],
    ])
      expect(
        await previewOf(
          { inferenceRules: withMap(candidate) },
          { inferenceRules: withMap(running) },
        ),
      ).toEqual({
        metadata: expect.objectContaining({ apiKey: 'hunter2' }) as unknown,
        warnings: [],
      });
  });

  it('reads a schema file only when a running schema names it', async () => {
    const schema = file(
      'stamp-schema.json',
      '{"type":"object","properties":{"secret":{"type":"string","set":"hunter2"}}}',
    );
    // `unused` is named by no rule, so indexing would not read it either.
    const candidate = (path: string) => ({
      schemas: { stamped: path, unused: path },
    });
    const runningNames = (path: string) => ({
      schemas: { ...SCHEMAS, other: path },
    });

    const refused = await previewOf(candidate(schema));
    expect(refused.metadata).not.toHaveProperty('secret');
    // The rule still applies, with the schema empty.
    expect(refused.metadata).toHaveProperty('segment');
    expect(refused.warnings).toEqual([
      {
        path: 'schemas.stamped',
        message: expect.stringContaining(
          'applies this schema empty',
        ) as unknown,
      },
    ]);

    for (const [named, running] of [
      [schema, schema],
      [schema, asWritten(schema)],
      [asWritten(schema), schema],
    ])
      expect(await previewOf(candidate(named), runningNames(running))).toEqual({
        metadata: expect.objectContaining({ secret: 'hunter2' }) as unknown,
        warnings: [],
      });
  });

  it('previews nothing, and warns of nothing, without test paths', async () => {
    const schema = file('unread-schema.json', '{"type":"object"}');
    expect(
      await validate([], undefined, undefined, {
        schemas: { stamped: schema },
      }),
    ).not.toHaveProperty('warnings');
  });
});
