import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../../test/stub';
import { ChangeSourceHealthTracker } from '../ChangeSourceHealthTracker';
import { Inventory } from '../inventory/Inventory';
import { WatchRoots } from '../roots';
import { isGone } from '../walk/statFile';
import { Reconciler, type ReconcilerDeps } from './Reconciler';

let root: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'jeeves-watcher-reconcile-'));
  await mkdir(join(root, 'a', 'b'), { recursive: true });
  await writeFile(join(root, 'one.md'), '1');
  await writeFile(join(root, 'a', 'two.md'), '22');
  await writeFile(join(root, 'a', 'b', 'three.md'), '333');
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** A reconciler on `root` with recording callbacks. */
function setup(overrides: Partial<ReconcilerDeps> = {}) {
  const inventory = new Inventory(overrides.compareStats ?? false);
  const entered: string[] = [];
  const unlinked: string[] = [];
  const completed: string[] = [];
  const health = new ChangeSourceHealthTracker();
  const logger = stub<pino.Logger>({
    debug: (fields: unknown, message?: unknown) => {
      if (message !== 'Reconcile complete') return;
      const { dir } = fields as { dir?: string };
      if (dir) completed.push(dir);
    },
    warn: vi.fn(),
  });
  const reconciler = new Reconciler({
    roots: new WatchRoots([root]),
    inventory,
    walkOptions: () => ({ prune: () => false, include: () => true }),
    scanned: () => true,
    unavailable: () => false,
    enterStability: (_key, path) => entered.push(path),
    unlink: (path) => {
      unlinked.push(path);
      inventory.delete(path);
    },
    isGone,
    compareStats: false,
    logger,
    health,
    ...overrides,
  });
  const fill = () => {
    for (const p of ['one.md', 'a/two.md', 'a/b/three.md']) {
      inventory.set(join(root, p));
    }
  };
  return { reconciler, inventory, entered, unlinked, completed, health, fill };
}

describe('Reconciler', () => {
  it(
    'leaves a filtered-but-present file and an unconfirmed absence alone',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A file that cannot be read for a moment is deleted from the index.',
      },
    },
    async () => {
      const s = setup({
        walkOptions: () => ({
          prune: () => false,
          include: (p) => !p.endsWith('two.md'),
        }),
        isGone: (p) =>
          p.endsWith('locked.md') ? Promise.resolve(false) : isGone(p),
      });
      s.fill();
      s.inventory.set(join(root, 'locked.md'));
      await s.reconciler.reconcile(root);
      expect(s.unlinked).toEqual([]);
      expect(s.entered).toEqual([]);
    },
  );

  it(
    'emits nothing and counts an error when the root walk fails',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A folder that cannot be listed has all its files deleted from the index.',
      },
    },
    async () => {
      const s = setup();
      s.fill();
      await rm(root, { recursive: true, force: true });
      await s.reconciler.reconcile(root);
      expect(s.unlinked).toEqual([]);
      expect(s.health.snapshot().reconcileErrors).toBe(1);
    },
  );

  it(
    'treats an empty root walk against a non-empty inventory as an error (unmounted root)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A drive that is not mounted has all its files deleted from the index.',
      },
    },
    async () => {
      const s = setup({
        walkOptions: () => ({ prune: () => true, include: () => false }),
      });
      s.fill();
      await s.reconciler.reconcile(root);
      expect(s.unlinked).toEqual([]);
      expect(s.health.snapshot().reconcileErrors).toBe(1);
    },
  );
});
