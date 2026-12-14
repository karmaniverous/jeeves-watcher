/**
 * @module api/catalog/facetsCleanValues.test
 * End to end over the rules engine, the values index and the facets lister (D209, issue #324): documents whose rules point at objects, missing paths, empty strings or a legacy `${…}` set leave no junk in `listFacets`, and a rebuild after the rule is fixed drops the old values.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { InferenceRule } from '../../config/types';
import { updateValues } from '../../processor/valuesIndex';
import { applyRules, compileRules } from '../../rules';
import { makeConfig } from '../../test/facetsDeps';
import { makeAttributes } from '../../test/fileAttributes';
import { ValuesManager } from '../../values';
import { createFacetsLister } from './facetsHandler';

const logger = pino({ level: 'silent' });

/** A rule matching every document, with one inline schema. */
const rule = (
  name: string,
  properties: Record<string, Record<string, unknown>>,
): InferenceRule => ({
  name,
  description: name,
  match: { type: 'object' },
  schema: [{ properties }],
});

/** The host's two rules as they stood (2026-12-13). */
const BROKEN = [
  rule('json-participants', {
    participants: { type: 'string', set: '{{json.participants}}' },
  }),
  rule('linkedin-thread', {
    participants: {
      type: 'array',
      uiHint: 'multiselect',
      set: '${json.participantNames}',
    },
    last_message_from: {
      type: 'string',
      uiHint: 'multiselect',
      set: '{{json.lastMessageFrom}}',
    },
  }),
];

/** The same rules after the host fix. */
const FIXED = [
  rule('json-participants', {
    participants: { type: 'string', set: '{{json.participants}}' },
  }),
  rule('linkedin-thread', {
    participants: {
      type: 'array',
      uiHint: 'multiselect',
      set: '{{json.participantNames}}',
    },
    last_message_from: {
      type: 'string',
      uiHint: 'multiselect',
      set: '{{json.lastMessageFrom}}',
    },
  }),
];

const DOCS = [
  {
    participants: [{ name: 'Ann' }],
    participantNames: ['Ann'],
    lastMessageFrom: 'Ann',
  },
  {
    participants: [{ name: 'Ann' }, { name: 'Bo' }],
    participantNames: ['Ann', 'Bo'],
    lastMessageFrom: '',
  },
  { participants: [{ name: 'Cy' }], participantNames: ['Cy'] },
].map((json) => ({ ...makeAttributes(), json }));

describe('listFacets values from real rules (D209)', () => {
  let dir: string;
  let values: ValuesManager;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'facets-clean-'));
    values = new ValuesManager(dir, logger);
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  /** Index every document under the rules, then list the facets. */
  async function index(rules: InferenceRule[]) {
    const compiled = compileRules(rules);
    for (const attributes of DOCS) {
      const result = await applyRules(compiled, attributes, {
        logger: { warn: () => undefined },
        warnedObjectSets: new Set(),
      });
      updateValues(values, result.ruleFields, result.metadata);
    }
    const list = createFacetsLister({
      getConfig: () => makeConfig(rules),
      valuesManager: values,
      configDir: dir,
    });
    return Object.fromEntries(list().facets.map((f) => [f.field, f.values]));
  }

  it('lists no object text or empty string (the array-typed ${…} set fails coercion)', async () => {
    const facets = await index(BROKEN);
    expect(facets).toEqual({ participants: [], last_message_from: ['Ann'] });
  });

  it('lists the fixed rule values, and a rebuild drops the old ones', async () => {
    await index(BROKEN);
    values.clearAll(); // what a full or unrestricted rules reindex does first
    const facets = await index(FIXED);
    expect(facets).toEqual({
      participants: ['Ann', 'Bo', 'Cy'],
      last_message_from: ['Ann'],
    });
  });
});
