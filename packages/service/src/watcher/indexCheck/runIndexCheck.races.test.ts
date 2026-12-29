import { describe, expect, it } from 'vitest';

import { runIndexCheck } from './runIndexCheck';
import { file, kept, PAD, setup } from './runIndexCheck.fixtures';

describe('runIndexCheck while events, stops and rebuilds happen', () => {
  it(
    'leaves a candidate still on disk, and one an event added meanwhile',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The check deletes files from the index that are still on the disk.',
      },
    },
    async () => {
      const pads = [kept('/r'), kept('/r/more')];
      const s = setup({
        inventory: pads.flatMap((p) => p.paths),
        gone: ['/r/added.md'],
        payloads: [
          ...pads.flatMap((p) => p.payloads),
          file('/r/present.md'),
          file('/r/added.md'),
        ],
      });
      s.deps.isGone = (path) => {
        if (path === '/r/present.md') {
          // The event for added.md lands while present.md is stat-checked.
          s.inventory.add('/r/added.md');
          return Promise.resolve(false);
        }
        return Promise.resolve(true);
      };
      await runIndexCheck(s.deps);
      expect(s.calls).toEqual([]);
      expect(s.health.snapshot()).toMatchObject({
        checked: 2 * PAD + 2,
        removed: 0,
        capped: 0,
      });
    },
  );
});
