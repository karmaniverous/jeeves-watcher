import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { validateStateDirOverlap } from './validateStateDirOverlap';

// Use resolve() to construct platform-appropriate absolute paths.
const base = resolve('/testdata');
const content = resolve(base, 'content');
const contentState = resolve(content, 'state');

describe('validateStateDirOverlap', () => {
  it(
    'throws when stateDir is a child of a watch path',
    {
      meta: {
        harm: 'unwanted-run',
        catches:
          'The service indexes its own state files, which change with every run, without end.',
      },
    },
    () => {
      expect(() => {
        validateStateDirOverlap(contentState, [content]);
      }).toThrow(/inside watch path/);
    },
  );
});
