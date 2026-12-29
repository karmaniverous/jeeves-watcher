import { afterEach, describe, expect, it, vi } from 'vitest';

import { eventually } from '../test/waitFor';
import {
  startWatcherHarness,
  type WatcherHarness,
} from '../test/watcherHarness';
import type * as WalkerModule from './walk/Walker';

vi.mock('./walk/Walker', async (importOriginal) => {
  const actual = await importOriginal<typeof WalkerModule>();
  return {
    ...actual,
    walk: () => Promise.reject(new Error('EACCES: permission denied')),
  };
});

describe('FileSystemWatcher: a failed start walk (parcel source)', () => {
  let harness: WatcherHarness | undefined;

  afterEach(async () => {
    await harness?.close();
    harness = undefined;
  });

  it(
    'marks the root walk-failed for the index check',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A folder that could not be read at the start has its files deleted from the index.',
      },
    },
    async () => {
      harness = await startWatcherHarness({
        files: { 'a.md': 'a' },
        watch: () => ({ changeSource: 'parcel' }),
      });
      const view = harness.watcher.indexCheckView;
      if (!view) throw new Error('no view after start');
      const [root] = view.roots;
      await eventually(() => {
        expect(view.skipReason(root)).toBe('walkFailed');
      });
    },
  );
});
