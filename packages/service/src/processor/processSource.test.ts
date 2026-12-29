import pino from 'pino';
import { describe, expect, it, type Mock, vi } from 'vitest';

import type { InferenceRule } from '../config/types';
import type { EmbeddingProvider } from '../embedding';
import { contentHash } from '../hash';
import type { IssuesManager } from '../issues';
import { pointId, sourcePointId } from '../pointId';
import { compileRules } from '../rules';
import type { SourceRetrievalResult, SourceRetriever } from '../sources';
import { stub } from '../test/stub';
import { normalizeDocumentKey } from '../util/documentKey';
import type { VectorStoreClient } from '../vectorStore';
import { DocumentProcessor } from './index';

const REF = 'app://chat/thread/AbC';
const BODY = { userId: 'u1', content: 'hello world' };

const rules: InferenceRule[] = [
  {
    name: 'chat',
    description: 'Chat',
    match: { type: 'object', required: ['source', 'json'] },
    schema: [
      {
        type: 'object',
        properties: {
          user_id: { type: 'string', set: '{{json.userId}}' },
          file_path: { type: 'string', set: 'evil' },
          source: { type: 'string', set: 'evil' },
        },
      },
    ],
  },
];

type Mocks = Record<
  | 'getPayload'
  | 'upsert'
  | 'delete'
  | 'setPayload'
  | 'deletePayload'
  | 'keywordIndexReady'
  | 'existingIds',
  Mock
> &
  Record<'embed' | 'record' | 'clear' | 'retrieve', Mock>;

function setup(
  result: SourceRetrievalResult = { kind: 'document', body: BODY },
  existing: Record<string, unknown> | null = null,
) {
  const mocks: Mocks = {
    getPayload: vi.fn().mockResolvedValue(existing),
    upsert: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
    setPayload: vi.fn().mockResolvedValue(undefined),
    keywordIndexReady: vi.fn().mockReturnValue(false),
    existingIds: vi.fn((ids: string[]) => Promise.resolve(ids)),
    deletePayload: vi.fn().mockResolvedValue(undefined),
    embed: vi.fn((texts: string[]) => Promise.resolve(texts.map(() => [0.1]))),
    record: vi.fn(),
    clear: vi.fn(),
    retrieve: vi.fn().mockResolvedValue(result),
  };
  const retriever: SourceRetriever = {
    resolve: vi.fn(),
    retrieve: mocks.retrieve,
  };
  const embeddingProvider: EmbeddingProvider = {
    dimensions: 1,
    embed: mocks.embed,
  };
  const enrichmentStore = {
    get: vi.fn().mockReturnValue(null),
    set: vi.fn(),
    delete: vi.fn(),
    move: vi.fn(),
    list: vi.fn().mockReturnValue([]),
    close: vi.fn(),
  };
  const processor = new DocumentProcessor({
    config: { chunkSize: 1000, chunkOverlap: 0 },
    embeddingProvider,
    vectorStore: stub<VectorStoreClient>(mocks),
    compiledRules: compileRules(rules),
    logger: pino({ level: 'silent' }),
    enrichmentStore,
    issuesManager: stub<IssuesManager>({
      record: mocks.record,
      clear: mocks.clear,
      get: vi.fn(),
    }),
    sourceRetriever: retriever,
  });
  return { processor, mocks, enrichmentStore };
}

/** Chunk-0 payload a previous indexing of BODY stored. */
function storedPayload(overrides: Record<string, unknown> = {}) {
  return {
    user_id: 'u1',
    matched_rules: ['chat'],
    source: REF,
    source_rule: 'chat',
    content_hash: contentHash('hello world'),
    total_chunks: 1,
    chunk_index: 0,
    chunk_text: 'hello world',
    created_at: 100,
    modified_at: 200,
    line_start: 1,
    line_end: 1,
    ...overrides,
  };
}

/** Process {@link REF} through the processor's source operations. */
const run = (processor: DocumentProcessor, rule = 'chat') =>
  processor.sourceOperations().process(REF, rule);

describe('DocumentProcessor source processing', () => {
  it(
    'keys points by the exact reference (case-sensitive, not normalised)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Two documents whose names differ only in case replace each other.',
      },
    },
    async () => {
      const lower = 'app://chat/thread/abc';
      expect(sourcePointId(REF, 0)).not.toBe(sourcePointId(lower, 0));
      // Normalising would have produced the lower-case reference's ID.
      expect(pointId(REF, 0)).toBe(sourcePointId(lower, 0));

      const { processor, mocks } = setup();
      await run(processor);
      expect(mocks.getPayload).toHaveBeenCalledWith(sourcePointId(REF, 0));
      // The stores beside the vector store key by it as well.
      expect(normalizeDocumentKey(REF)).toBe(REF);
    },
  );

  it(
    'keeps enrichment on reprocess (unchanged, nothing written)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A new notification of a document drops the metadata added by hand.',
      },
    },
    async () => {
      const stored = storedPayload({ note: 'kept' });
      const { processor, mocks, enrichmentStore } = setup(undefined, stored);
      enrichmentStore.get.mockReturnValue({ note: 'kept' });
      expect(await run(processor)).toMatchObject({ status: 'unchanged' });
      expect(enrichmentStore.get).toHaveBeenCalledWith(REF);
      expect(enrichmentStore.delete).not.toHaveBeenCalled();
      expect(mocks.deletePayload).not.toHaveBeenCalled();
      expect(mocks.setPayload).not.toHaveBeenCalled();
    },
  );
});
