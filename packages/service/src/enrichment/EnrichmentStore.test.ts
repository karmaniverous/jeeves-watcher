import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { EnrichmentStore } from './EnrichmentStore';

let stateDir: string;
let store: EnrichmentStore;

beforeEach(() => {
  stateDir = mkdtempSync(join(tmpdir(), 'enrichment-test-'));
  store = new EnrichmentStore(stateDir);
});

afterEach(() => {
  store.close();
  rmSync(stateDir, { recursive: true, force: true });
});

describe('EnrichmentStore', () => {
  describe('get/set', () => {
    it(
      'merges metadata on subsequent set',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'Adding one field to a document drops the fields that were added before.',
        },
      },
      () => {
        store.set('/file.txt', { domain: 'test' });
        store.set('/file.txt', { category: 'docs' });
        const result = store.get('/file.txt');
        expect(result).toEqual({ domain: 'test', category: 'docs' });
      },
    );
  });

  describe('persistence', () => {
    it(
      'survives close and reopen',
      {
        meta: {
          harm: 'data-loss',
          catches: 'Metadata added by hand is gone after a restart.',
        },
      },
      () => {
        store.set('/file.txt', { persistent: true });
        store.close();

        const store2 = new EnrichmentStore(stateDir);
        expect(store2.get('/file.txt')).toEqual({ persistent: true });
        store2.close();

        // Reassign so afterEach close doesn't fail
        store = new EnrichmentStore(stateDir);
      },
    );
  });
});
