/**
 * @module embedding/checkVectors.test
 * The provider answer check: one vector per text, each of the configured size.
 */

import { describe, expect, it } from 'vitest';

import { checkVectors } from './checkVectors';

describe('checkVectors', () => {
  it('returns vectors of the right count and size', () => {
    const vectors = [
      [1, 2],
      [3, 4],
    ];
    expect(checkVectors('X', vectors, 2, 2)).toBe(vectors);
  });

  it('refuses another count, naming the provider', () => {
    expect(() => checkVectors('Gemini', [[1, 2]], 2, 2)).toThrow(
      'Gemini embedding returned 1 vectors for 2 texts',
    );
  });

  it('refuses another size', () => {
    expect(() => checkVectors('Bedrock', [[1, 2, 3]], 1, 2)).toThrow(
      'Bedrock embedding returned invalid dimensions: expected 2, got 3',
    );
  });
});
