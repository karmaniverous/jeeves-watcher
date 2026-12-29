import { afterEach, describe, expect, it, vi } from 'vitest';

import { CHUNK0_FILTER, runIndexCheck } from './runIndexCheck';
import { file, kept, PAD, setup } from './runIndexCheck.fixtures';

afterEach(() => {
  vi.useRealTimers();
});

describe('runIndexCheck', () => {
  it(
    'deletes gone files through the VCS hook, then the processor, and reports done',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file deleted while the service was down stays in the search.',
      },
    },
    async () => {
      const pad = kept('/r');
      const { deps, calls, health, store } = setup({
        inventory: pad.paths,
        gone: ['/r/gone.md'],
        payloads: [...pad.payloads, file('/r/gone.md')],
      });
      await runIndexCheck(deps);
      expect(calls).toEqual(['vcs unlink /r/gone.md', 'delete /r/gone.md']);
      expect(store.scrollPage).toHaveBeenCalledWith(
        CHUNK0_FILTER,
        1000,
        undefined,
        ['file_path'],
      );
      expect(health.snapshot()).toMatchObject({
        state: 'done',
        checked: PAD + 1,
        removed: 1,
        skippedRoots: 0,
        capped: 0,
      });
      expect(health.snapshot().at).not.toBeNull();
    },
  );

  it(
    'skips unavailable, unwatched, walk-failed and gone roots, touching nothing under them',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A folder that is away for a moment has its files deleted from the index.',
      },
    },
    async () => {
      const roots = ['/a', '/b', '/c', '/d', '/e'];
      const pads = roots.map(kept);
      const { deps, calls, health } = setup({
        roots,
        skip: { '/a': 'unavailable', '/b': 'unwatched', '/c': 'walkFailed' },
        goneRoots: ['/d'],
        inventory: pads.flatMap((p) => p.paths),
        gone: roots.map((r) => `${r}/x.md`),
        payloads: [
          ...pads.flatMap((p) => p.payloads),
          ...roots.map((r) => file(`${r}/x.md`)),
        ],
      });
      await runIndexCheck(deps);
      expect(calls).toEqual(['vcs unlink /e/x.md', 'delete /e/x.md']);
      expect(health.snapshot()).toMatchObject({
        state: 'done',
        checked: PAD + 1,
        removed: 1,
        skippedRoots: 4,
      });
    },
  );

  it(
    'deletes nothing under a root over the cap, and still checks the others',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A folder that looks nearly empty by mistake has all its files deleted from the index.',
      },
    },
    async () => {
      // 21 of 100 missing: above both the 20-document floor and 10% (D198).
      const docs = Array.from({ length: 100 }, (_, i) => `/r/${String(i)}.md`);
      const missing = docs.slice(79);
      const { deps, calls, health } = setup({
        roots: ['/r', '/s'],
        inventory: [
          ...docs.slice(0, 79),
          ...Array.from({ length: 9 }, (_, i) => `/s/${String(i)}.md`),
        ],
        gone: [...missing, '/s/gone.md'],
        payloads: [
          ...docs.map(file),
          ...Array.from({ length: 9 }, (_, i) => file(`/s/${String(i)}.md`)),
          file('/s/gone.md'),
        ],
      });
      await runIndexCheck(deps);
      expect(calls).toEqual(['vcs unlink /s/gone.md', 'delete /s/gone.md']);
      expect(health.snapshot()).toMatchObject({
        checked: 110,
        removed: 1,
        capped: 1,
      });
    },
  );

  it(
    'never touches source documents or points outside the roots',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The check deletes documents that came from a source, not from a folder.',
      },
    },
    async () => {
      const { deps, calls, health } = setup({
        gone: ['/elsewhere/a.md', 'app://chat/1'],
        payloads: [
          { source: 'app://chat/1' },
          file('/elsewhere/a.md'),
          file('/rx/a.md'),
        ],
      });
      await runIndexCheck(deps);
      expect(calls).toEqual([]);
      expect(health.snapshot()).toMatchObject({ checked: 0, removed: 0 });
    },
  );
});
