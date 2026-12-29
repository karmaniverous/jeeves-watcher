import { describe, expect, it } from 'vitest';

import { stub } from '../../test/stub';
import { ReindexTracker } from '../ReindexTracker';
import type { isDegraded } from './statusHandler';
import { createCatalogStatusSource } from './statusHandler';

const okEmbedding = {
  state: 'ok' as const,
  lastSuccessAt: '2026-11-04T00:00:00.000Z',
  lastError: null,
  failingSince: null,
  backoffUntil: null,
};
const vcs = (trippedRoots: number) => ({
  roots: 1,
  pending: 0,
  trippedRoots,
  oldestTrippedAt: trippedRoots > 0 ? '2026-11-04T00:00:00.000Z' : null,
});

function source(deps: {
  embedding?: Parameters<typeof isDegraded>[0];
  trippedRoots?: number;
}) {
  const { embedding } = deps;
  return createCatalogStatusSource(
    stub({
      vectorStore: {
        getCollectionInfo: () =>
          Promise.resolve({ pointCount: 1, dimensions: 3 }),
      },
      getConfig: () => ({ vectorStore: { collectionName: 'c' } }),
      version: '0.21.0',
      reindexTracker: new ReindexTracker(),
      ...(embedding ? { getEmbeddingHealth: () => stub(embedding) } : {}),
      ...(deps.trippedRoots === undefined
        ? {}
        : { getVcsHealth: () => vcs(deps.trippedRoots ?? 0) }),
    }),
  );
}

describe('GET /status degraded (D88)', () => {
  it(
    'is degraded with HTTP 200 while embeddings are failing',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'The status stays healthy although nothing can be indexed.',
      },
    },
    async () => {
      const failing = {
        ...okEmbedding,
        state: 'failing' as const,
        lastError: { at: '2026-11-04T00:02:00.000Z', code: 'http_503' },
        failingSince: '2026-11-04T00:02:00.000Z',
      };
      const result = await source({ embedding: failing })();
      expect(result.status).toBe(200);
      expect(result.body.status).toBe('degraded');
      const text = JSON.stringify(result.body.health.embedding);
      expect(text).not.toMatch(/message|path/u);
    },
  );

  it(
    'is degraded with HTTP 200 while a VCS breaker is tripped',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The status stays healthy although changes are no longer committed.',
      },
    },
    async () => {
      const result = await source({
        embedding: okEmbedding,
        trippedRoots: 1,
      })();
      expect(result.status).toBe(200);
      expect(result.body.status).toBe('degraded');
    },
  );
});
