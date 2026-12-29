import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import type { JsonFileStoreOptions } from './JsonFileStore';
import { TestJsonFileStore } from './TestJsonFileStore';

function makeLogger() {
  return stub<JsonFileStoreOptions['logger']>({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn().mockReturnThis(),
  });
}

describe('JsonFileStore', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = mkdtempSync(join(tmpdir(), 'jw-jfs-'));
  });

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true });
  });

  it(
    'warns and returns empty on corrupt file',
    {
      meta: {
        harm: 'outage',
        catches: 'A damaged state file keeps the service from starting.',
      },
    },
    () => {
      const filePath = join(tmpDir, 'store.json');
      writeFileSync(filePath, '{{not json}}');

      const logger = makeLogger();
      const store = new TestJsonFileStore({ filePath, logger });
      const data = store.doLoad();

      expect(data).toEqual({ items: [] });
      expect(logger.warn).toHaveBeenCalled();
    },
  );
});
