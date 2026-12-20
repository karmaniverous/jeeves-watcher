/**
 * @module api/catalog/configValidateHandler.confine.test
 * `config/validate` test paths read a candidate's `.json` rule-map file or file-based global schema only when the running config names the same file, however each spells its path (#330).
 */

import { relative } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import {
  contentRule,
  file,
  preview,
  removeDir,
  SCHEMAS,
} from '../../test/configValidatePreview';

afterAll(removeDir);

/** The metadata a target file previews with, under this candidate and running config. */
async function metadataOf(
  candidate: Record<string, unknown>,
  running?: Record<string, unknown>,
) {
  const target = file('confined.json', '{"kind":"note"}');
  const [result] = (await preview(
    [target],
    undefined,
    undefined,
    candidate,
    running,
  )) as [{ metadata: Record<string, unknown> }];
  return result.metadata;
}

/** The json rule with this map. */
const withMap = (map: string) => [{ ...contentRule('json-note', 'json'), map }];

/** A running config entry's spelling of a path: relative to the config directory, as a loaded config keeps it. */
const asWritten = (path: string) => relative(process.cwd(), path);

describe('config/validate reads only the files the running config names (#330)', () => {
  it('reads a rule map file only when a running rule already uses it', async () => {
    const creds = file('creds.json', '{"apiKey":"hunter2"}');
    const candidate = { inferenceRules: withMap(creds) };

    expect(await metadataOf(candidate)).not.toHaveProperty('apiKey');
    expect(
      await metadataOf(candidate, { inferenceRules: withMap(creds) }),
    ).toMatchObject({ apiKey: 'hunter2' });
    expect(
      await metadataOf(candidate, {
        inferenceRules: withMap(asWritten(creds)),
      }),
    ).toMatchObject({ apiKey: 'hunter2' });
  });

  it('reads a schema file only when a running schema names it', async () => {
    const schema = file(
      'stamp-schema.json',
      '{"type":"object","properties":{"secret":{"type":"string","set":"hunter2"}}}',
    );
    const candidate = { schemas: { stamped: schema } };
    const runningNames = (path: string) => ({
      schemas: { ...SCHEMAS, other: path },
    });

    const refused = await metadataOf(candidate);
    expect(refused).not.toHaveProperty('secret');
    // The rule still applies, with the schema empty.
    expect(refused).toHaveProperty('segment');
    expect(await metadataOf(candidate, runningNames(schema))).toMatchObject({
      secret: 'hunter2',
    });
    expect(
      await metadataOf(candidate, runningNames(asWritten(schema))),
    ).toMatchObject({ secret: 'hunter2' });
  });
});
