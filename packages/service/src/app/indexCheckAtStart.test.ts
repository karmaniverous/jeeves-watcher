import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { normalizeSlashes } from '../util/normalizeSlashes';
import type { IndexCheckView } from '../watcher/indexCheck/view';
import { IndexCheckAtStart, type IndexCheckHost } from './indexCheckAtStart';

/** A root of ten indexed documents, one gone from disk and inventory. */
function fixture(options: { enabled?: boolean; root?: string } = {}) {
  const tmp = normalizeSlashes(
    options.root ?? join(tmpdir(), 'jeeves-watcher-no-such-root'),
  );
  const payloads = [
    ...Array.from({ length: 9 }, (_, i) => ({
      file_path: `${tmp}/k${String(i)}.md`,
    })),
    { file_path: `${tmp}/gone.md` },
  ];
  const view: IndexCheckView = {
    roots: [tmp],
    skipReason: () => undefined,
    has: (path) => !path.endsWith('gone.md'),
    live: () => true,
  };
  const deleteFile = vi.fn(() => Promise.resolve());
  const onFileChange = vi.fn();
  const scrollPage = vi.fn(() =>
    Promise.resolve({
      points: payloads.map((payload, i) => ({ id: String(i), payload })),
    }),
  );
  const host = stub<IndexCheckHost>({
    config: stub({
      watch: stub({
        paths: [`${tmp}/**`],
        ...(options.enabled === undefined
          ? {}
          : { indexCheckOnStart: options.enabled }),
      }),
    }),
    vectorStore: stub({ scrollPage }),
    processor: stub({ deleteFile }),
    vcsCoordinator: stub({ onFileChange }),
    logger: pino({ level: 'silent' }),
  });
  return { host, view, deleteFile, onFileChange, scrollPage };
}

/** An `IndexCheckAtStart` over the fixture's host. */
function create(host: IndexCheckHost) {
  return new IndexCheckAtStart(() => host);
}

describe('IndexCheckAtStart', () => {
  it(
    'stops on shutdown, mid-run, deleting nothing',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A check interrupted by a shutdown deletes documents it has not verified.',
      },
    },
    async () => {
      const root = await mkdtemp(join(tmpdir(), 'index-check-app-'));
      try {
        const f = fixture({ root });
        const check = create(f.host);
        check.onInitialScanComplete(f.view);
        await check.stop();
        expect(f.deleteFile).not.toHaveBeenCalled();
        expect(check.snapshot().state).toBe('failed');
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});
