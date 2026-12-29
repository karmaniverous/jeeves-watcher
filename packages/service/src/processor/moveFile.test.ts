import pino from 'pino';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { EmbeddingProvider } from '../embedding';
import type { IssuesManager } from '../issues';
import type { VectorStoreClient } from '../vectorStore';
import { documentChunkIds } from './documentIdentity';
import { DocumentProcessor, type ProcessorConfig } from './index';

// Mock buildMergedMetadata so we don't touch the filesystem
vi.mock('./buildMetadata', () => ({
  buildMergedMetadata: vi.fn(),
}));

// Mock node:fs/promises readFile for fileHash
vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal()),
  readFile: vi.fn().mockResolvedValue(Buffer.from('mock')),
}));

import { stub } from '../test/stub';
import { buildMergedMetadata } from './buildMetadata';

const mockedBuildMergedMetadata = buildMergedMetadata as Mock;

interface MockVectorStore {
  getPayload: Mock;
  upsert: Mock;
  delete: Mock;
  setPayload: Mock;
  getPointsWithVectors: Mock;
}

interface MockEnrichmentStore {
  get: Mock;
  set: Mock;
  delete: Mock;
  move: Mock;
  list: Mock;
  close: Mock;
}

interface MockIssuesManager {
  record: Mock;
  clear: Mock;
}

interface MockValuesManager {
  update: Mock;
}

function createMocks() {
  const vectorStore: MockVectorStore = {
    getPayload: vi.fn().mockResolvedValue({ total_chunks: 2 }),
    upsert: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    setPayload: vi.fn().mockResolvedValue(undefined),
    getPointsWithVectors: vi.fn().mockResolvedValue([
      {
        id: 'old-id-0',
        vector: [0.1, 0.2, 0.3],
        payload: {
          file_path: '/old.txt',
          chunk_index: 0,
          total_chunks: 2,
          content_hash: 'abc',
          chunk_text: 'hello',
        },
      },
      {
        id: 'old-id-1',
        vector: [0.4, 0.5, 0.6],
        payload: {
          file_path: '/old.txt',
          chunk_index: 1,
          total_chunks: 2,
          content_hash: 'abc',
          chunk_text: 'world',
        },
      },
    ]),
  };

  const enrichmentStore: MockEnrichmentStore = {
    get: vi.fn().mockReturnValue(null),
    set: vi.fn(),
    delete: vi.fn(),
    move: vi.fn(),
    list: vi.fn().mockReturnValue([]),
    close: vi.fn(),
  };

  const issuesManager: MockIssuesManager = {
    record: vi.fn(),
    clear: vi.fn(),
  };

  const valuesManager: MockValuesManager = {
    update: vi.fn(),
  };

  const embeddingProvider: EmbeddingProvider = {
    dimensions: 3,
    embed: vi.fn(),
  };

  const config: ProcessorConfig = {};
  const logger = pino({ level: 'silent' });

  return {
    vectorStore,
    enrichmentStore,
    issuesManager,
    valuesManager,
    embeddingProvider,
    config,
    logger,
  };
}

function defaultMergedMetadata() {
  return {
    metadata: { domain: 'test' },
    extracted: { text: 'hello world', frontmatter: null, json: null },
    renderedContent: null,
    matchedRules: ['rule1'],
    ruleFields: { rule1: ['domain'] },
    inferred: { domain: 'test' },
    enrichment: null,
    attributes: {},
    dates: { createdAt: 1700000000, modifiedAt: 1700100000 },
  };
}

describe('DocumentProcessor.moveFile', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedBuildMergedMetadata.mockResolvedValue(defaultMergedMetadata());
  });

  it(
    'indexes the new path as a create when the old path has no points, dropping its issue (#305)',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file that is renamed before it was indexed is never indexed.',
      },
    },
    async () => {
      const {
        vectorStore,
        enrichmentStore,
        issuesManager,
        embeddingProvider,
        config,
        logger,
      } = createMocks();
      // A file rejected or failed at the old path: no points, an issue.
      vectorStore.getPayload.mockResolvedValue(null);
      vectorStore.getPointsWithVectors.mockResolvedValue([]);
      const embed = vi.fn().mockResolvedValue([[0.7, 0.8, 0.9]]);
      embeddingProvider.embed = embed;
      const contentHashCache = {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
      };

      const processor = new DocumentProcessor({
        config,
        embeddingProvider,
        vectorStore: stub<VectorStoreClient>(vectorStore),
        compiledRules: [],
        logger,
        enrichmentStore,
        issuesManager: stub<IssuesManager>(issuesManager),
        contentHashCache: stub(contentHashCache),
      });
      await processor.moveFile('/old.txt', '/new.txt');

      expect(issuesManager.clear).toHaveBeenCalledWith('/old.txt');
      expect(contentHashCache.delete).toHaveBeenCalledWith('/old.txt');
      expect(enrichmentStore.move).toHaveBeenCalledWith('/old.txt', '/new.txt');
      expect(embed).toHaveBeenCalled();
      expect(vectorStore.upsert).toHaveBeenCalledOnce();
      const created = vectorStore.upsert.mock.calls[0][0] as {
        payload: Record<string, unknown>;
        vector: number[];
      }[];
      expect(created[0].payload.file_path).toBe('/new.txt');
      expect(created[0].vector).toEqual([0.7, 0.8, 0.9]);
      // Nothing at the old path was deleted: there was nothing there.
      const [oldChunk] = documentChunkIds(
        { kind: 'file', filePath: '/old.txt' },
        1,
      );
      const deleted = vectorStore.delete.mock.calls.flat(2);
      expect(deleted).not.toContain(oldChunk);
    },
  );
});
