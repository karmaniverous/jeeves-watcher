/**
 * @module extractors/frontmatterWriter.test
 * {@link stringifyFrontmatter} against js-yaml 5.6's `dump(obj, { skipInvalid: true })`: the values `skipInvalid` drops, numbers, dates, anchors, explicit keys, the document end marker, and a seeded random sample of strings and shapes.
 */

import { dump } from 'js-yaml';
import { describe, expect, it } from 'vitest';

import { stringifyFrontmatter, writeNumber } from './frontmatterWriter';

/** js-yaml's output, which the writer must match byte for byte. */
const jsYaml = (obj: Record<string, unknown>): string =>
  dump(obj, { skipInvalid: true });

const shared = { name: 'shared' };
const cyclic: Record<string, unknown> = { name: 'loop' };
const sameDate = new Date('2026-12-20T07:13:00Z');
cyclic.self = cyclic;

const CASES: [string, Record<string, unknown>][] = [
  ['an undefined value drops its key', { a: undefined, b: 1 }],
  [
    'a function, a symbol or a bigint drops its key',
    {
      f: () => 1,
      s: Symbol('s'),
      n: 10n,
      k: 'kept',
    },
  ],
  ['an undefined array item becomes null', { a: [1, undefined, 2] }],
  ['other unwritable array items drop', { a: [1, () => 2, Symbol('x'), 3] }],
  ['only unwritable values: an empty mapping', { f: () => 1 }],
  [
    'integers and floats',
    {
      i: [0, -7, 2 ** 53, 2 ** 64],
      f: [-0, 1.5, 1e21, 1e-7, Number.NaN, Infinity, -Infinity],
    },
  ],
  [
    'dates',
    {
      d: new Date('2026-01-02T00:00:00Z'),
      t: new Date('2026-01-02T03:04:05.006Z'),
    },
  ],
  [
    'a date outside the years 0 to 9999 drops',
    {
      late: new Date(Date.UTC(10000, 0, 1)),
      early: new Date(Date.UTC(-1, 0, 1)),
      a: [new Date(Date.UTC(10000, 0, 1)), 1],
      kept: new Date(Date.UTC(9999, 11, 31)),
    },
  ],
  [
    'a document marker as a top-level key is quoted, but not nested',
    { '---': 1, '--- x': 2, '...': 3, '---x': 4, n: { '---': 5, '...': 6 } },
  ],
  ['booleans and null', { t: true, f: false, n: null }],
  ['empty collections', { a: [], m: {}, nested: [[], {}] }],
  [
    'nested sequences and mappings',
    {
      a: [[1, [2]], { b: [{ c: 'd' }] }],
    },
  ],
  [
    'a repeated object is anchored',
    { a: shared, b: [shared], c: { d: shared } },
  ],
  ['a cycle is anchored', { root: cyclic }],
  ['a repeated Date is written twice', { a: sameDate, b: [sameDate] }],
  [
    'a __proto__ key stays a key',
    JSON.parse('{"__proto__": {"x": 1}}') as Record<string, unknown>,
  ],
  ['a << key is quoted', { '<<': 1, m: { '<<': 'x' } }],
  ['a key with a line break is explicit', { 'a\nb': 1, n: { 'c\nd': [1] } }],
  ['a key over 1024 characters is explicit', { ['k'.repeat(1030)]: 'v' }],
  ['a key of 1025 characters is explicit', { ['k'.repeat(1025)]: 'v' }],
  ['a key of 1024 characters is implicit', { ['k'.repeat(1024)]: 'v' }],
  ['typed-looking keys are quoted', { yes: 1, '1': 2, '': 3, null: 4 }],
  [
    'a final block scalar that keeps its breaks ends the document',
    {
      a: 'x',
      b: 'line\n\n',
    },
  ],
  ['a lone line break is double-quoted', { a: '\n' }],
  ['an earlier kept block scalar does not', { a: 'line\n\n', b: 'x' }],
  ['a final empty collection after a kept block', { a: 'line\n\n', b: [] }],
  ['a final alias after a kept block', { s: shared, a: 'line\n\n', b: shared }],
  [
    'a final empty collection after a kept block in a sequence',
    { a: ['line\n\n', []] },
  ],
  [
    'a final alias after a kept block in a sequence',
    { s: shared, a: ['line\n\n', shared] },
  ],
  ['a final kept block in a sequence', { a: [1, 'line\n\n'] }],
  ['a final number after a kept block', { a: 'line\n\n', b: 1 }],
  [
    'long lines fold; short, empty and more-indented lines do not',
    {
      a: `${'w '.repeat(60)}end\nshort\n\n  indented ${'x '.repeat(50)}\n${'y '.repeat(50)}\n${'z'.repeat(90)} tail`,
      deep: { b: [`\n${'v '.repeat(45)}`] },
      lead: `  ${'s '.repeat(50)}`,
      // A line of 100 spaces' worth with no break past the width.
      unbreakable: `${'u'.repeat(100)} ${'u'.repeat(100)}`,
    },
  ],
  [
    'quoting: indicators, invisibles, quotes and escapes',
    {
      ind: [
        '- a',
        ': b',
        '#c',
        'a #b',
        'a: b',
        '?x',
        '&a',
        '*a',
        '!t',
        '|',
        '>',
      ],
      inv: ['tab\there', '\u00a0nbsp', '\u2028', '\ufeffbom', '   '],
      quote: ["it's", 'say "hi"', 'back\\slash'],
      escape: ['\x00\x07\x08\x0b\x0c\r\x1b\x85\u2029\x01\u0080'],
      eq: '=',
    },
  ],
  ['a kept block scalar as the final key', { a: 1, ['k\n\n']: 'v' }],
];

describe('stringifyFrontmatter', () => {
  it.each(CASES)('%s', (_, obj) => {
    expect(stringifyFrontmatter(obj)).toBe(jsYaml(obj));
  });

  it('writes numbers as js-yaml does', () => {
    expect(
      [0, -0, 3, 1.5, 1e21, -1e21, 1e-7, Number.NaN, Infinity, -Infinity].map(
        writeNumber,
      ),
    ).toEqual([
      '0',
      '-0.0',
      '3',
      '1.5',
      '1.e+21',
      '-1.e+21',
      '1.e-7',
      '.nan',
      '.inf',
      '-.inf',
    ]);
  });
});

/** A seeded generator, so a failure names a reproducible case. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** Pieces that exercise quoting, escaping, folding and typed-looking text. */
const PIECES = [
  'a',
  'word',
  ' ',
  '  ',
  ':',
  ': ',
  ' #',
  '#',
  '-',
  '- ',
  "'",
  '"',
  '\n',
  '\n\n',
  'é',
  '中文',
  '🔴',
  '\t',
  '1',
  '0o7',
  '1_0',
  '2026-01-02',
  'yes',
  'null',
  '!',
  '&',
  '*',
  '?',
  '|',
  '>',
  '%',
  '@',
  '`',
  ',',
  '[',
  ']',
  '{',
  '}',
  'x'.repeat(30),
  'long text here',
  '\\',
  '~',
  '\u00a0',
  '\u2028',
  '\r',
  '\x00',
  '---',
  '...',
  '=',
  '<<',
  '.inf',
  '\ufeff',
  '1e400',
];

describe('stringifyFrontmatter on a seeded random sample', () => {
  const next = random(20261220);
  const pick = <T>(items: T[]): T => items[Math.floor(next() * items.length)];
  const text = (): string =>
    Array.from({ length: Math.floor(next() * 25) }, () => pick(PIECES)).join(
      '',
    );
  const value = (depth: number): unknown => {
    const roll = next();
    if (depth > 2 || roll < 0.6) return text();
    if (roll < 0.65)
      return Math.floor(next() * 1e6) / (next() < 0.5 ? 1 : 1000);
    if (roll < 0.8)
      return Array.from({ length: Math.floor(next() * 4) }, () =>
        value(depth + 1),
      );
    return Object.fromEntries(
      Array.from({ length: Math.floor(next() * 4) }, (_, i) => [
        next() < 0.8 ? `k${String(i)}` : text(),
        value(depth + 1),
      ]),
    );
  };
  const samples = Array.from({ length: 3000 }, () =>
    Object.fromEntries(
      Array.from({ length: 1 + Math.floor(next() * 4) }, (_, i) => [
        next() < 0.9 ? `key${String(i)}` : text(),
        value(0),
      ]),
    ),
  );

  it('matches js-yaml on every sample', () => {
    const differ = samples.filter(
      (obj) => stringifyFrontmatter(obj) !== jsYaml(obj),
    );
    expect(differ).toEqual([]);
  });
});
