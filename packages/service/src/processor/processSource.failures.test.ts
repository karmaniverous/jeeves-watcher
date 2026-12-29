import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { doc, RULE, sourceReindexFixture } from '../test/sourceReindexFixture';
import type { VectorStore } from '../vectorStore';
import type { PipelineContext } from './documentPipeline';
import {
  processSourceDocument,
  type SourceProcessingDeps,
} from './processSource';
import type { SourceResolver } from './resolvers/SourceResolver';

const REF = 'app://chat/thread/x';

/** Pipeline over the fixture's store and issues. */
function pipelineOf(
  f: ReturnType<typeof sourceReindexFixture>,
): PipelineContext {
  return {
    embeddingProvider: { dimensions: 1, embed: f.embed },
    vectorStore: f.store as unknown as VectorStore,
    logger: pino({ level: 'silent' }),
    issuesManager: f.issues,
  };
}

/** A resolver that always answers `outcome`. */
const resolverOf = (outcome: unknown) =>
  ({ resolve: () => Promise.resolve(outcome) }) as unknown as SourceResolver;

describe('processSource failures', () => {
  it(
    'records upsert_error and keeps points and enrichment when the 404 delete fails',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A delete that fails halfway loses the metadata added by hand.',
      },
    },
    async () => {
      const f = sourceReindexFixture({ [REF]: doc('u1', 'hello') });
      await f.index(REF);
      f.store.delete.mockRejectedValueOnce(new Error('qdrant down'));
      const enrichmentStore = { delete: vi.fn() };

      const result = await processSourceDocument(
        {
          pipeline: pipelineOf(f),
          resolver: resolverOf({ kind: 'gone' }),
          enrichmentStore:
            enrichmentStore as unknown as SourceProcessingDeps['enrichmentStore'],
        },
        REF,
        RULE,
      );

      expect(result).toEqual({
        source: REF,
        status: 'failed',
        error: { code: 'upsert_error', message: 'qdrant down' },
      });
      expect(enrichmentStore.delete).not.toHaveBeenCalled();
      expect(f.store.points.size).toBe(1);
      expect(f.issues.get(REF)).toEqual([
        expect.objectContaining({ type: 'upsert_error', rule: RULE }),
      ]);
    },
  );
});
