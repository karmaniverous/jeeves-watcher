import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../../config/types';
import type { IssuesManager } from '../../issues';
import type { DocumentProcessor } from '../../processor';
import { stub } from '../../test/stub';
import type { ValuesManager } from '../../values';
import { executeReindex, prepareReindex } from '../executeReindex';
import { ReindexTracker } from '../ReindexTracker';
import {
  type CatalogReindexDeps,
  createCatalogReindexHandler,
} from './reindexHandler';

const PLAN = { total: 5, toProcess: 5, toDelete: 0, byRoot: {} };
const PREPARED = { plan: PLAN, fileList: ['a.md'], sources: undefined };

// Mock the reindex execution to avoid actual file processing.
vi.mock('../executeReindex', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  executeReindex: vi.fn(),
  prepareReindex: vi.fn(),
}));

const mockedExecute = vi.mocked(executeReindex);
const mockedPrepare = vi.mocked(prepareReindex);

beforeEach(() => {
  mockedExecute.mockReset().mockResolvedValue({
    filesProcessed: 5,
    durationMs: 100,
    errors: 0,
    plan: PLAN,
  });
  mockedPrepare.mockReset().mockResolvedValue(PREPARED);
});

function createDeps() {
  return {
    getConfig: () =>
      stub<JeevesWatcherConfig>({
        watch: stub({ paths: ['**/*.md'] }),
        embedding: { provider: 'mock', model: 'test', dimensions: 3 },
        vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
      }),
    processor: stub<DocumentProcessor>({}),
    logger: pino({ level: 'silent' }),
    reindexTracker: new ReindexTracker(),
    valuesManager: stub<ValuesManager>({
      clearAll: vi.fn(),
      getAll: vi.fn().mockReturnValue({}),
    }),
    issuesManager: stub<IssuesManager>({
      getAll: vi.fn().mockReturnValue({}),
    }),
  } satisfies CatalogReindexDeps;
}

/** Run the handler with a body; return the result status and body. */
async function run(deps: CatalogReindexDeps, body: object = {}) {
  const result = await createCatalogReindexHandler(deps)(
    { params: {}, query: {}, body },
    stub({}),
  );
  return { status: result.status, sent: result.body as unknown };
}

describe('createCatalogReindexHandler', () => {
  it(
    'returns dry_run status from the prepared plan only',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'A dry run of a reindex processes the files.',
      },
    },
    async () => {
      const { sent } = await run(createDeps(), { scope: 'full', dryRun: true });
      expect(sent).toEqual({ status: 'dry_run', scope: 'full', plan: PLAN });
      expect(mockedPrepare).toHaveBeenCalledTimes(1);
      expect(mockedExecute).not.toHaveBeenCalled();
    },
  );
});
