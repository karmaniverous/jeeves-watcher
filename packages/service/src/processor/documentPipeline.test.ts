import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { IssueRecord } from '../issues/types';
import { stub } from '../test/stub';
import type { VectorStore } from '../vectorStore';
import type { DocumentIdentity } from './documentIdentity';
import {
  deleteDocumentPoints,
  indexDocument,
  type PipelineContext,
} from './documentPipeline';
import type { ResolvedDocument } from './resolvers/types';

const TEXT = 'hello world';

function document(
  identity: DocumentIdentity,
  metadata: Record<string, unknown> = { user_id: 'u1' },
  text = TEXT,
): ResolvedDocument {
  return {
    identity,
    text,
    splitterExt: '.txt',
    metadata,
    metadataWithRules: { ...metadata, matched_rules: ['r'] },
    matchedRules: ['r'],
    renderAs: 'txt',
    transformed: false,
    onUnchanged: identity.kind === 'source' ? 'refresh' : 'skip',
    logLabel: identity.kind === 'source' ? 'Source document' : 'File',
    dates: () => Promise.resolve({ createdAt: 1, modifiedAt: 2 }),
  };
}

function setup(existing: Record<string, unknown> | null = null) {
  const issues: Record<string, IssueRecord[]> = {};
  const store = {
    getPayload: vi.fn().mockResolvedValue(existing),
    upsert: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    setPayload: vi.fn().mockResolvedValue(undefined),
    keywordIndexReady: vi.fn().mockReturnValue(false),
    existingIds: vi.fn((ids: string[]) => Promise.resolve(ids)),
    deletePayload: vi.fn().mockResolvedValue(undefined),
  };
  const issuesManager = {
    record: vi.fn(),
    clear: vi.fn((key: string) => {
      Reflect.deleteProperty(issues, key);
    }),
    get: (key: string) => issues[key],
  };
  const embed = vi.fn((texts: string[]) =>
    Promise.resolve(texts.map(() => [0.1])),
  );
  const ctx: PipelineContext = {
    embeddingProvider: { dimensions: 1, embed },
    vectorStore: stub<VectorStore>(store),
    logger: pino({ level: 'silent' }),
    issuesManager,
  };
  return { ctx, store, issues, embed };
}

const source: DocumentIdentity = {
  kind: 'source',
  ref: 'app://t/1',
  rule: 'r',
};

describe('indexDocument unchanged content', () => {
  it(
    'rejects on a failed chunk-0 read instead of re-embedding as new',
    {
      meta: {
        harm: 'money',
        catches:
          'A vector store that fails for a moment has every document embedded again.',
      },
    },
    async () => {
      const { ctx, store, embed } = setup();
      store.getPayload.mockRejectedValue(new Error('qdrant down'));
      await expect(indexDocument(ctx, document(source))).rejects.toThrow(
        'qdrant down',
      );
      expect(embed).not.toHaveBeenCalled();
      expect(store.upsert).not.toHaveBeenCalled();
    },
  );
});

describe('deleteDocumentPoints', () => {
  it(
    'rejects on a failed chunk-0 read instead of deleting only chunk 0',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A deleted file stays in the search, and nothing says so.',
      },
    },
    async () => {
      const { store } = setup();
      store.getPayload.mockRejectedValue(new Error('qdrant down'));
      await expect(
        deleteDocumentPoints(stub<VectorStore>(store), source),
      ).rejects.toThrow('qdrant down');
      expect(store.delete).not.toHaveBeenCalled();
    },
  );
});
