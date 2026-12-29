import { mkdtempSync, rmSync } from 'node:fs';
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

import { contentHash } from '../hash';
import { IssuesManager } from '../issues';
import type { VectorStoreClient } from '../vectorStore';
import { DocumentProcessor } from './index';

vi.mock('./buildMetadata', () => ({ buildMergedMetadata: vi.fn() }));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal()),
  stat: vi.fn().mockResolvedValue({
    birthtimeMs: 1700000000000,
    mtimeMs: 1700100000000,
  }),
  readFile: vi.fn().mockResolvedValue(Buffer.from('mock file content')),
}));

import { stub } from '../test/stub';
import { buildMergedMetadata } from './buildMetadata';

const mockedBuild = buildMergedMetadata as Mock;
const FILE = '/docs/a.md';

function merged(text = 'hello world') {
  return {
    dates: { createdAt: 1700000000, modifiedAt: 1700100000 },
    metadata: { domain: 'test' },
    extracted: { text, frontmatter: null, json: null },
    renderedContent: null,
    matchedRules: ['rule1'],
  };
}

describe('DocumentProcessor issue recording (#255)', () => {
  let tempDir: string;
  let issues: IssuesManager;
  let vectorStore: Record<
    'getPayload' | 'upsert' | 'delete' | 'setPayload',
    Mock
  >;
  let embed: Mock;
  let processor: DocumentProcessor;

  beforeEach(() => {
    vi.clearAllMocks();
    tempDir = mkdtempSync(join(tmpdir(), 'processor-issues-'));
    const logger = pino({ level: 'silent' });
    issues = new IssuesManager(tempDir, logger);
    vectorStore = {
      getPayload: vi.fn().mockResolvedValue(null),
      upsert: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      setPayload: vi.fn().mockResolvedValue(undefined),
    };
    embed = vi.fn().mockResolvedValue([[0.1, 0.2, 0.3]]);
    processor = new DocumentProcessor({
      config: { chunkSize: 1000, chunkOverlap: 200 },
      embeddingProvider: { dimensions: 3, embed },
      vectorStore: stub<VectorStoreClient>(vectorStore),
      compiledRules: [],
      logger,
      issuesManager: issues,
    });
    mockedBuild.mockResolvedValue(merged());
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it(
    'records extraction_error when metadata extraction fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file that cannot be read is missing from the search, and no issue says so.',
      },
    },
    async () => {
      mockedBuild.mockRejectedValue(new Error('cannot read'));
      await processor.processFile(FILE);
      expect(issues.get(FILE)).toEqual([
        expect.objectContaining({
          type: 'extraction_error',
          operation: 'Failed to process file',
          message: 'cannot read',
        }),
      ]);
    },
  );

  it(
    'records embedding_error when the provider fails, without upserting',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file that could not be embedded is missing from the search, and no issue says so.',
      },
    },
    async () => {
      embed.mockRejectedValue(new Error('429 quota'));
      await processor.processFile(FILE);
      expect(issues.get(FILE)?.[0]).toMatchObject({
        type: 'embedding_error',
        message: '429 quota',
      });
      expect(vectorStore.upsert).not.toHaveBeenCalled();
    },
  );

  it(
    'records upsert_error when the vector store write fails',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file that could not be stored is missing from the search, and no issue says so.',
      },
    },
    async () => {
      vectorStore.upsert.mockRejectedValue(new Error('qdrant down'));
      await processor.processFile(FILE);
      expect(issues.get(FILE)?.[0]).toMatchObject({
        type: 'upsert_error',
        message: 'qdrant down',
      });
    },
  );

  it(
    'records a rule that failed on a file it still indexes',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A file is stored without the metadata of a broken rule, and no issue says so.',
      },
    },
    async () => {
      mockedBuild.mockResolvedValue({
        ...merged(),
        ruleErrors: [{ rule: 'chat', stage: 'schema', message: 'bad path' }],
      });
      await processor.processFile(FILE);
      expect(vectorStore.upsert).toHaveBeenCalledOnce();
      expect(issues.get(FILE)?.[0]?.message).toBe(
        'Rule "chat" schema failed: bad path',
      );
    },
  );

  it(
    'keeps an upsert_error when content is unchanged on retry',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The issue of a half-written document disappears although nothing was repaired.',
      },
    },
    async () => {
      issues.record(FILE, 'upsert_error', 'partial');
      vectorStore.getPayload.mockResolvedValue({
        content_hash: contentHash('hello world'),
        total_chunks: 1,
      });
      await processor.processFile(FILE);
      expect(issues.get(FILE)?.[0]?.type).toBe('upsert_error');
    },
  );
});
