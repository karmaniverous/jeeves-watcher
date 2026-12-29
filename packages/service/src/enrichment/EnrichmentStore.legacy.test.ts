import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EnrichmentStore } from './EnrichmentStore';

const fixture = join(
  dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'enrichments.better-sqlite3.sqlite',
);

let stateDir: string;
let store: EnrichmentStore;

beforeEach(() => {
  stateDir = mkdtempSync(join(tmpdir(), 'enrichment-legacy-'));
  copyFileSync(fixture, join(stateDir, 'enrichments.sqlite'));
  store = new EnrichmentStore(stateDir);
});

afterEach(() => {
  store.close();
  rmSync(stateDir, { recursive: true, force: true });
});

describe('EnrichmentStore (legacy better-sqlite3 database)', () => {
  it(
    'reads legacy metadata, including merged and moved rows',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'After an update the metadata added by hand is no longer found.',
      },
    },
    () => {
      expect(store.get('D:\\Docs\\Report.md')).toEqual({
        domain: 'docs',
        tags: ['a', 'b'],
        category: 'reports',
      });
      expect(store.get('/notes/alpha.txt')).toEqual({
        priority: 1,
        nested: { ok: true },
      });
      expect(store.get('/new/moved.txt')).toEqual({ moved: 'yes' });
      expect(store.get('/old/moved.txt')).toBeNull();
      expect(store.get('/deleted.txt')).toBeNull();
    },
  );

  it(
    'merges into, moves and deletes legacy rows',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'After an update the metadata of older documents can no longer be changed.',
      },
    },
    () => {
      store.set('d:/docs/report.md', { category: 'final', extra: true });
      expect(store.get('d:/docs/report.md')).toEqual({
        domain: 'docs',
        tags: ['a', 'b'],
        category: 'final',
        extra: true,
      });

      store.move('/notes/alpha.txt', '/notes/beta.txt');
      expect(store.get('/notes/alpha.txt')).toBeNull();
      expect(store.get('/notes/beta.txt')).toEqual({
        priority: 1,
        nested: { ok: true },
      });

      store.delete('/new/moved.txt');
      expect(store.list()).toEqual(['/notes/beta.txt', 'd:/docs/report.md']);
    },
  );
});
