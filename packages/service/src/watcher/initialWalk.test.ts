import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { initialWalk } from './initialWalk';
import type { WalkedFile } from './walk/Walker';

const logger = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() });

/** A fake walker: `dirs` directories, `files` files per root. */
function fakeWalk(files: Record<string, number>, dirs = 3) {
  return vi.fn(
    (root: string, options: { onDirectory?: (dir: string) => void }) => {
      if (!(root in files)) return Promise.reject(new Error('ENOENT'));
      for (let d = 0; d < dirs; d++)
        options.onDirectory?.(`${root}/d${String(d)}`);
      const found = new Map<string, WalkedFile>();
      for (let i = 0; i < files[root]; i++) {
        const path = `${root}/f${String(i)}.md`;
        found.set(path, { path, size: i, mtimeMs: 10 });
      }
      return Promise.resolve(found);
    },
  );
}

const filters = { prune: () => false, include: () => true };

describe('initialWalk', () => {
  it(
    'logs a root it cannot walk, reports it failed (D197) and no directories',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A folder that cannot be read is left out of the index without a word.',
      },
    },
    async () => {
      const log = logger();
      const onRootFailed = vi.fn();
      await expect(
        initialWalk('/missing', {
          events: { add: vi.fn() },
          filters,
          logger: stub(log),
          live: () => true,
          onRootFailed,
          walk: fakeWalk({}),
        }),
      ).resolves.toBe(0);
      expect(log.warn).toHaveBeenCalledOnce();
      expect(onRootFailed).toHaveBeenCalledWith('/missing');
    },
  );
});
