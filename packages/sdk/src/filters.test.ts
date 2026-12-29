/**
 * @module filters.test
 * That combining filters never widens them.
 */

import { describe, expect, it } from 'vitest';

import { f } from './filters';

const A = { key: 'a', match: { value: 1 } };
const B = { key: 'b', match: { value: 'x' } };
const C = { key: 'c', match: { value: true } };
const a = f.eq('a', 1);
const b = f.eq('b', 'x');
const c = f.eq('c', true);

describe(
  'combined filters',
  {
    meta: {
      harm: 'access',
      catches:
        "A filter built from several parts matches more than it says, so a user sees or deletes another user's documents.",
    },
  },
  () => {
    it('keeps every part of an and, with a second or as its own group', () => {
      expect(f.and(a, f.not(b), f.or(b, c), f.or(c, a))).toEqual({
        must: [A, { should: [C, A] }],
        should: [B, C],
        must_not: [B],
      });
    });

    it('keeps an and inside an or together', () => {
      expect(f.or(f.and(a, b), c)).toEqual({ should: [{ must: [A, B] }, C] });
    });

    it('negates each part of an or, and an and as a whole', () => {
      expect(f.not(f.or(a, b))).toEqual({ must_not: [A, B] });
      expect(f.not(f.and(a, b))).toEqual({ must_not: [{ must: [A, B] }] });
    });
  },
);
