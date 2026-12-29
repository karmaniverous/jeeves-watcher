import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { waitFor } from '../test/waitFor';
import {
  eventsOf as of,
  startWatcherHarness,
  type WatcherHarness,
} from '../test/watcherHarness';
import { ChangeSourceHealthTracker } from './ChangeSourceHealthTracker';

describe('FileSystemWatcher (parcel source, real filesystem)', () => {
  let harness: WatcherHarness | undefined;

  afterEach(async () => {
    await harness?.close();
    harness = undefined;
  });

  it(
    'walks the initial set, then follows add, change and unlink',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A new, changed or deleted file never reaches the index.',
      },
    },
    async () => {
      const changeSourceHealth = new ChangeSourceHealthTracker();
      harness = await startWatcherHarness({
        files: { 'a.md': 'a', 'sub/b.md': 'b' },
        watch: () => ({ changeSource: 'parcel' }),
        options: () => ({ changeSourceHealth }),
      });
      const h = harness;
      expect(of(h, 'create').sort()).toEqual(['a.md', 'sub/b.md']);
      expect(changeSourceHealth.snapshot().source).toBe('parcel');
      await h.write('c.md', 'c');
      await waitFor(() => of(h, 'create').includes('c.md'));
      await h.write('a.md', 'a changed');
      await waitFor(() => of(h, 'modify').includes('a.md'));
      await rm(join(h.root, 'sub', 'b.md'));
      await waitFor(() => of(h, 'delete').includes('sub/b.md'));
      expect(h.watcher.getWatchedFiles()).toHaveLength(2);
    },
  );
});
