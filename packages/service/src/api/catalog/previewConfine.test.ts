/**
 * @module api/catalog/previewConfine.test
 * `fitsCeiling`: only a regular file at or under the ceiling fits; a directory or a path that cannot be stat'ed does not.
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { fitsCeiling } from './previewConfine';

const dir = mkdtempSync(join(tmpdir(), 'jw-fits-ceiling-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('fitsCeiling', () => {
  const file = join(dir, 'five.txt');
  writeFileSync(file, '12345');

  it.each([
    ['a file at the ceiling', file, 5, true],
    ['a file over the ceiling', file, 4, false],
    ['a directory', dir, 1e9, false],
    ['a missing path', join(dir, 'missing.txt'), 1e9, false],
  ])('%s', (_name, path, max, expected) => {
    expect(fitsCeiling(path, max)).toBe(expected);
  });
});
