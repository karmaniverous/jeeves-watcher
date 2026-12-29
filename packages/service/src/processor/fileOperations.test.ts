import pino from 'pino';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import type { EmbeddingProvider } from '../embedding';
import type { IssuesManager } from '../issues';
import type { IssueRecord } from '../issues/types';
import type { RuleApplicationError } from '../rules';
import type { VectorStoreClient } from '../vectorStore';
import { DocumentProcessor } from './index';

vi.mock('./buildMetadata', () => ({ buildMergedMetadata: vi.fn() }));

vi.mock('node:fs/promises', async (importOriginal) => ({
  ...(await importOriginal()),
  stat: vi.fn().mockResolvedValue({ birthtimeMs: 1000, mtimeMs: 2000 }),
  readFile: vi.fn().mockResolvedValue(Buffer.from('content')),
}));

import { stub } from '../test/stub';
import { buildMergedMetadata } from './buildMetadata';

const STORED_PATH = 'C:/Docs/Report.md';

const templateError: RuleApplicationError = {
  rule: 'r',
  stage: 'template',
  message: 'boom',
};

function setup() {
  const issues: Record<string, IssueRecord[]> = {};
  const issuesManager = {
    record: vi.fn(
      (
        key: string,
        type: IssueRecord['type'],
        message: string,
        options: Partial<IssueRecord> = {},
      ) => {
        (issues[key] ??= []).push({ ...options, type, message, timestamp: 0 });
      },
    ),
    clear: vi.fn((key: string) => {
      Reflect.deleteProperty(issues, key);
    }),
    get: (key: string) => issues[key],
  };
  const vectorStore = {
    getPayload: vi.fn().mockResolvedValue({
      total_chunks: 1,
      file_path: STORED_PATH,
      matched_rules: ['r'],
    }),
    upsert: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    setPayload: vi.fn().mockResolvedValue(undefined),
    keywordIndexReady: vi.fn().mockReturnValue(false),
    existingIds: vi.fn((ids: string[]) => Promise.resolve(ids)),
    deletePayload: vi.fn().mockResolvedValue(undefined),
    getPointsWithVectors: vi.fn().mockResolvedValue([
      {
        id: 'old-0',
        vector: [0.1],
        payload: {
          file_path: '/old.md',
          chunk_index: 0,
          total_chunks: 1,
          domain: 'old',
          stale: 'gone from the rules',
        },
      },
    ]),
  };
  const enrichmentStore = {
    get: vi.fn().mockReturnValue(null),
    set: vi.fn(),
    delete: vi.fn(),
    move: vi.fn(),
    list: vi.fn(),
    close: vi.fn(),
  };
  const embeddingProvider: EmbeddingProvider = {
    dimensions: 1,
    embed: vi.fn().mockResolvedValue([[0.1]]),
  };
  const processor = new DocumentProcessor({
    config: {},
    embeddingProvider,
    vectorStore: stub<VectorStoreClient>(vectorStore),
    compiledRules: [],
    logger: pino({ level: 'silent' }),
    issuesManager: stub<IssuesManager>(issuesManager),
    enrichmentStore,
  });
  return { processor, vectorStore, issues, enrichmentStore };
}

function mockBuilt(ruleErrors: RuleApplicationError[] = []) {
  (buildMergedMetadata as Mock).mockResolvedValue({
    metadata: { domain: 'docs' },
    extracted: { text: 'hello world' },
    renderedContent: null,
    matchedRules: ['r'],
    renderAs: null,
    ruleErrors,
    metadataWithRules: { domain: 'docs', matched_rules: ['r'] },
    dates: { createdAt: 1, modifiedAt: 2 },
  });
}

describe('file operations', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBuilt();
  });

  it(
    'records a rules-update interpolation failure as an issue',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A rule that fails on a document leaves no issue.',
      },
    },
    async () => {
      mockBuilt([templateError]);
      const { processor, vectorStore, issues } = setup();
      await processor.processRulesUpdate(STORED_PATH);
      expect(vectorStore.setPayload).toHaveBeenCalledOnce();
      expect(issues[STORED_PATH]).toEqual([
        expect.objectContaining({
          type: 'interpolation_error',
          message: 'Rule "r" template failed: boom',
          details: [templateError],
        }),
      ]);
    },
  );
});
