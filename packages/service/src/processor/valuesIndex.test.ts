/**
 * @module processor/valuesIndex.test
 * Each matched rule records only its own fields in the values index (D209 part 4).
 */

import { describe, expect, it, vi } from 'vitest';

import { updateValues } from './valuesIndex';

describe('updateValues', () => {
  it('records under each rule only the fields it lists', () => {
    const update = vi.fn();
    updateValues(
      { update },
      { generic: ['participants'], thread: ['kind', 'tags'] },
      { participants: '[object Object]', kind: 'thread', tags: ['a'] },
    );
    expect(update.mock.calls).toEqual([
      ['generic', { participants: '[object Object]' }],
      ['thread', { kind: 'thread', tags: ['a'] }],
    ]);
  });

  it('skips a listed field the document does not hold', () => {
    const update = vi.fn();
    updateValues({ update }, { r: ['missing', 'kind'] }, { kind: 'k' });
    expect(update).toHaveBeenCalledWith('r', { kind: 'k' });
  });

  it('does nothing without a values index', () => {
    expect(() => {
      updateValues(undefined, { r: ['kind'] }, { kind: 'k' });
    }).not.toThrow();
  });
});
