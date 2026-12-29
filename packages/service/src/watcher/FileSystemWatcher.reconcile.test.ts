import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { waitFor } from '../test/waitFor';
import {
  startWatcherHarness,
  type WatcherHarness,
} from '../test/watcherHarness';
import { ChangeSourceHealthTracker } from './ChangeSourceHealthTracker';

let harness: WatcherHarness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

/** A harness reporting to a fresh change-source health tracker. */
async function start(files: Record<string, string> = {}) {
  const health = new ChangeSourceHealthTracker();
  harness = await startWatcherHarness({
    files,
    options: () => ({ changeSourceHealth: health }),
  });
  return { h: harness, health };
}

describe('FileSystemWatcher reconciliation', () => {
  it(
    'unlinks a file whose unlink was missed, confirmed by lstat',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A deleted file whose event was missed stays in the search for good.',
      },
    },
    async () => {
      const { h, health } = await start({ 'a.md': 'a' });
      h.watcher.inventory!.set(join(h.root, 'ghost.md'));
      h.watcher.resubscribed(h.root);
      await waitFor(() => h.seen().includes('delete:ghost.md'));
      expect(health.snapshot()).toMatchObject({
        resubscribes: 1,
        reconcileEvents: 1,
      });
      expect(
        h.watcher.inventory!.get(join(h.root, 'ghost.md')),
      ).toBeUndefined();
    },
  );

  it(
    'adds a missed file at the next periodic reconcile (D111)',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A file whose event was missed is never indexed.',
      },
    },
    async () => {
      const health = new ChangeSourceHealthTracker();
      harness = await startWatcherHarness({
        files: { 'a.md': 'a' },
        options: () => ({
          changeSourceHealth: health,
          getReconcileIntervalMs: () => 300,
        }),
      });
      const h = harness;
      h.watcher.inventory!.delete(join(h.root, 'a.md')); // as if never reported
      await waitFor(() => health.snapshot().reconcileEvents === 1);
      expect(h.seen()).toEqual(['create:a.md', 'create:a.md']);
    },
  );
});
