import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { indexFile } from './indexFile';

let dir: string;
let file: string;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-indexfile-'));
  file = join(dir, 'a.md');
  await writeFile(file, '0123456789', 'utf8');
});

afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

function context(limits?: { maxFileBytes: number }) {
  const vectorStore = {
    getPayload: vi.fn().mockResolvedValue({ total_chunks: 2 }),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const resolver = { resolve: vi.fn().mockResolvedValue({ kind: 'gone' }) };
  const logger = pino({ level: 'silent' });
  return {
    vectorStore,
    resolver,
    logger,
    ctx: stub<Parameters<typeof indexFile>[0]>({
      embeddingProvider: stub({}),
      vectorStore: stub(vectorStore),
      logger,
      resolver,
      ...(limits
        ? { limits: { maxChunksPerFile: 5000, maxTextBytes: 1e6, ...limits } }
        : {}),
    }),
  };
}

describe('indexFile', () => {
  describe('when extraction fails (D201)', () => {
    it(
      'keeps the points of a file that is locked',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'A file that is locked for a moment is deleted from the index.',
        },
      },
      async () => {
        const { ctx, resolver, vectorStore } = context();
        const systemError = Object.assign(new Error('EBUSY: read'), {
          code: 'EBUSY',
          syscall: 'open',
        });
        resolver.resolve.mockRejectedValue(systemError);
        await expect(indexFile(ctx, file)).rejects.toBe(systemError);
        expect(vectorStore.getPayload).not.toHaveBeenCalled();
        expect(vectorStore.delete).not.toHaveBeenCalled();
      },
    );

    it(
      'keeps the points on a Node error, with no syscall',
      {
        meta: {
          harm: 'data-loss',
          catches:
            'An error in the service itself deletes the file it was working on from the index.',
        },
      },
      async () => {
        const { ctx, resolver, vectorStore } = context();
        const nodeError = Object.assign(new Error('sqlite'), {
          code: 'ERR_SQLITE_ERROR',
        });
        resolver.resolve.mockRejectedValue(nodeError);
        await expect(indexFile(ctx, file)).rejects.toBe(nodeError);
        expect(vectorStore.delete).not.toHaveBeenCalled();
      },
    );
  });
});
