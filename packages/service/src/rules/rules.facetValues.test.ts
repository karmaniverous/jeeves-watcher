/**
 * @module rules/rules.facetValues.test
 * Clean `set` values (D209 parts 1 and 3) and the fields each matched rule records in the values index (part 4), through `applyRules`.
 */

import { describe, expect, it, vi } from 'vitest';

import type { InferenceRule } from '../config/types';
import { makeAttributes } from '../test/fileAttributes';
import type { RuleAttributes } from './attributes';
import { applyRules, compileRules } from './index';

/** A rule matching every document, with one inline schema. */
function rule(
  name: string,
  properties: Record<string, Record<string, unknown>>,
  extra: Partial<InferenceRule> = {},
): InferenceRule {
  return {
    name,
    description: name,
    match: { type: 'object' },
    schema: [{ properties }],
    ...extra,
  };
}

/** Attributes carrying the given JSON. */
const withJson = (json: Record<string, unknown>) =>
  ({ ...makeAttributes(), json }) as RuleAttributes;

const THREAD = withJson({
  participants: [{ name: 'Ann' }, { name: 'Bo' }],
  participantNames: ['Ann', 'Bo'],
  owner: { name: 'Ann' },
  title: '',
});

/** Apply rules with a fresh warning set and a spy logger. */
async function apply(rules: InferenceRule[], attributes = THREAD) {
  const warn = vi.fn();
  const result = await applyRules(compileRules(rules), attributes, {
    logger: { warn },
    warnedObjectSets: new Set(),
  });
  return { result, warn };
}

describe('set values that are objects (D209 part 1)', () => {
  it.each([
    ['an array of objects into a string field', 'string', 'participants'],
    ['an array of objects into an array field', 'array', 'participants'],
    ['an object into a string field', 'string', 'owner'],
  ])('leaves %s unset and warns', async (_label, type, path) => {
    const { result, warn } = await apply([
      rule('thread', { people: { type, set: `{{json.${path}}}` } }),
    ]);
    expect(result.metadata).not.toHaveProperty('people');
    expect(JSON.stringify(result.metadata)).not.toContain('[object Object]');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('Rule "thread" property "people"'),
    );
  });

  it('warns once per rule and property across documents', async () => {
    const warn = vi.fn();
    const warned = new Set<string>();
    const compiled = compileRules([
      rule('thread', {
        people: { type: 'string', set: '{{json.participants}}' },
        boss: { type: 'string', set: '{{json.owner}}' },
      }),
    ]);
    for (let i = 0; i < 3; i++) {
      await applyRules(compiled, THREAD, {
        logger: { warn },
        warnedObjectSets: warned,
      });
    }
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('keeps an array of strings as an array in an array field', async () => {
    const { result, warn } = await apply([
      rule('thread', {
        people: { type: 'array', set: '{{json.participantNames}}' },
      }),
    ]);
    expect(result.metadata).toEqual({ people: ['Ann', 'Bo'] });
    expect(warn).not.toHaveBeenCalled();
  });

  it('renders an array of strings into a string field as before', async () => {
    const { result } = await apply([
      rule('thread', {
        people: { type: 'string', set: '{{json.participantNames}}' },
      }),
    ]);
    expect(result.metadata).toEqual({ people: 'Ann,Bo' });
  });

  it('renders a template with surrounding text as before', async () => {
    const { result } = await apply([
      rule('thread', {
        label: { type: 'string', set: 'With {{json.participantNames}}' },
      }),
    ]);
    expect(result.metadata).toEqual({ label: 'With Ann,Bo' });
  });
});

describe('empty set values (D209 part 3)', () => {
  it.each([
    ['a missing path', '{{json.missing}}'],
    ['an empty JSON value', '{{json.title}}'],
    ['a literal empty string', ''],
  ])('leaves the field unset for %s', async (_label, set) => {
    const { result } = await apply([
      rule('thread', {
        title: { type: 'string', set },
        kind: { type: 'string', set: 'thread' },
      }),
    ]);
    expect(result.metadata).toEqual({ kind: 'thread' });
  });
});

describe('array set elements (D209 parts 1 and 3)', () => {
  it('drops an element that resolves to an object, and warns', async () => {
    const { result, warn } = await apply([
      rule('thread', {
        people: {
          type: 'array',
          set: ['{{json.owner}}', '{{json.participantNames.[0]}}'],
        },
      }),
    ]);
    expect(result.metadata['people']).toEqual(['Ann']);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('writes an element that is a path to strings as one joined element', async () => {
    const { result } = await apply([
      rule('thread', {
        names: { type: 'array', set: ['{{json.participantNames}}'] },
      }),
    ]);
    expect(result.metadata['names']).toEqual(['Ann,Bo']);
  });

  it('drops an element that renders empty', async () => {
    const { result } = await apply([
      rule('thread', { tags: { type: 'array', set: ['{{json.title}}', 'x'] } }),
    ]);
    expect(result.metadata['tags']).toEqual(['x']);
  });

  it('leaves the field unset when every element is dropped', async () => {
    const { result } = await apply([
      rule('thread', {
        people: { type: 'array', set: ['{{json.participants}}'] },
      }),
    ]);
    expect(result.metadata).not.toHaveProperty('people');
  });

  it('keeps an empty array set and elements that are not strings', async () => {
    const { result } = await apply([
      rule('thread', {
        none: { type: 'array', set: [] },
        nums: { type: 'array', set: [1, '{{json.participantNames.[1]}}'] },
      }),
    ]);
    expect(result.metadata['none']).toEqual([]);
    expect(result.metadata['nums']).toEqual([1, 'Bo']);
  });
});

describe('legacy ${…} sets (D209 part 2)', () => {
  it('still writes a string field as the literal text', async () => {
    const { result } = await apply([
      rule('thread', { from: { type: 'string', set: '${json.title}' } }),
    ]);
    expect(result.metadata['from']).toBe('${json.title}');
  });
});

describe('ruleFields (D209 part 4)', () => {
  it('lists the fields each rule produced, not those of other rules', async () => {
    const { result } = await apply([
      rule('generic', {
        participants: { type: 'string', set: '{{json.participantNames}}' },
      }),
      rule('thread', {
        participants: {
          type: 'array',
          uiHint: 'multiselect',
          set: '${json.participantNames}',
        },
        kind: { type: 'string', set: 'thread' },
      }),
    ]);
    // `thread`'s legacy set fails coercion, so `participants` is generic's.
    expect(result.metadata).toEqual({ participants: 'Ann,Bo', kind: 'thread' });
    expect(result.ruleFields).toEqual({
      generic: ['participants'],
      thread: ['kind'],
    });
  });

  it('lists a declared field no rule produced (enrichment may set it)', async () => {
    const { result } = await apply([
      rule('tagged', {
        tags: { type: 'array', uiHint: 'tags' },
        kind: { type: 'string', set: 'note' },
      }),
    ]);
    expect(result.ruleFields).toEqual({ tagged: ['kind', 'tags'] });
  });

  it('lists the fields a rule map produced', async () => {
    const { result } = await apply([
      {
        name: 'mapped',
        description: 'mapped',
        match: { type: 'object' },
        map: {
          first: {
            $: {
              method: '$.lib.get',
              params: ['$.input.json.participantNames', '0'],
            },
          },
        },
      },
    ]);
    expect(result.ruleFields).toEqual({ mapped: Object.keys(result.metadata) });
    expect(result.ruleFields['mapped']).toContain('first');
  });

  it('lists a matched rule with no fields as empty', async () => {
    const { result } = await apply([
      { name: 'bare', description: 'bare', match: { type: 'object' } },
    ]);
    expect(result.ruleFields).toEqual({ bare: [] });
  });
});
