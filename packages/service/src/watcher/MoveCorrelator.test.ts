import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';

import { ContentHashCache } from '../cache';
import { fileHash } from '../hash';
import { MoveCorrelator, type MoveCorrelatorOptions } from './MoveCorrelator';

let tmpDir: string;
let cache: ContentHashCache;
let onMove: Mock;
let onDelete: Mock;
let onCreate: Mock;

function createCorrelator(
  overrides: Partial<MoveCorrelatorOptions> = {},
): MoveCorrelator {
  return new MoveCorrelator({
    enabled: true,
    bufferMs: 200,
    contentHashCache: cache,
    logger: pino({ level: 'silent' }),
    onMove,
    onDelete,
    onCreate,
    ...overrides,
  });
}

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), 'jw-mc-'));
  cache = new ContentHashCache();
  onMove = vi.fn();
  onDelete = vi.fn();
  onCreate = vi.fn();
});

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

describe('MoveCorrelator', () => {
  it(
    'falls back to delete after timeout',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A deleted file stays in the search.',
      },
    },
    async () => {
      const oldPath = join(tmpDir, 'old.txt');
      await writeFile(oldPath, 'content', 'utf8');
      const hash = await fileHash(oldPath);
      cache.set(oldPath, hash);

      const correlator = createCorrelator({ bufferMs: 50 });
      correlator.handleUnlink(oldPath);

      // Wait for timeout
      await new Promise((r) => setTimeout(r, 100));

      expect(onDelete).toHaveBeenCalledWith(oldPath);
      expect(onMove).not.toHaveBeenCalled();
    },
  );
});
