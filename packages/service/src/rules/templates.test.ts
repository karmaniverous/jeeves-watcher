/**
 * @module rules/templates.test
 * Single-expression `set` detection, raw path lookup and the object check behind D209 part 1.
 */

import { describe, expect, it } from 'vitest';

import { makeAttributes } from '../test/fileAttributes';
import type { RuleAttributes } from './attributes';
import { holdsObject, lookupPath, singleExpressionPath } from './templates';

describe('singleExpressionPath', () => {
  it.each([
    ['{{json.participants}}', 'json.participants'],
    ['{{ json.a.b }}', 'json.a.b'],
    ['{{json.list.[0].name}}', 'json.list.[0].name'],
    ['{{file_path}}', 'file_path'],
  ])('reads the path of %s', (template, path) => {
    expect(singleExpressionPath(template)).toBe(path);
  });

  it.each([
    'Thread: {{json.title}}',
    '{{json.a}} {{json.b}}',
    '{{lowercase json.a}}',
    '{{{json.a}}}',
    '{{#each json.a}}x{{/each}}',
    '${json.a}',
    'plain',
  ])('is undefined for %s', (template) => {
    expect(singleExpressionPath(template)).toBeUndefined();
  });

  it('is undefined for a value that is not a string', () => {
    expect(singleExpressionPath(['{{json.a}}'])).toBeUndefined();
  });
});

describe('lookupPath', () => {
  const attributes = {
    ...makeAttributes(),
    json: { a: { b: [{ name: 'x' }] }, n: null, 'k.v': { deep: 1 } },
  } as RuleAttributes;

  it('reads a nested value, unwrapping [index] segments', () => {
    expect(lookupPath(attributes, 'json.a.b.[0].name')).toBe('x');
    expect(lookupPath(attributes, 'json.a.b')).toEqual([{ name: 'x' }]);
  });

  it('is undefined when a segment is missing or not an object', () => {
    expect(lookupPath(attributes, 'json.missing.x')).toBeUndefined();
    expect(lookupPath(attributes, 'json.n.x')).toBeUndefined();
    expect(lookupPath(attributes, 'json.a.b.[0].name.length')).toBeUndefined();
  });

  it('reads a [segment] holding a dot as one key', () => {
    expect(lookupPath(attributes, 'json.[k.v].deep')).toBe(1);
  });

  it('reads a leading this as the attributes themselves', () => {
    expect(lookupPath(attributes, 'this.json.a.b.[0].name')).toBe('x');
    expect(lookupPath(attributes, 'this')).toBe(attributes);
  });

  it('reads own properties only', () => {
    expect(lookupPath(attributes, 'json.toString')).toBeUndefined();
  });
});

describe('holdsObject', () => {
  it.each([
    [{ name: 'x' }, true],
    [[{ name: 'x' }], true],
    [['a', { name: 'x' }], true],
    [['a', 'b'], false],
    ['a', false],
    [null, false],
    [[null, 1], false],
    [undefined, false],
  ])('%j -> %s', (value, expected) => {
    expect(holdsObject(value)).toBe(expected);
  });
});
