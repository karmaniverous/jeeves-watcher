import { beforeEach, describe, expect, it, vi } from 'vitest';

import { executeReindex } from '../api/executeReindex';
import {
  FIELD_CHUNK_INDEX,
  FIELD_SOURCE,
  FIELD_SOURCE_RULE,
} from '../processor/payloadFields';
import { createMockLogger } from '../test/parcelStub';
import { stub } from '../test/stub';
import {
  type RestartFollowUpDeps,
  runRestartFollowUp,
} from './restartFollowUp';

vi.mock('../api/executeReindex', async (importActual) => ({
  ...(await importActual<Record<string, unknown>>()),
  executeReindex: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../vectorStore/collectionScroller', () => ({
  collectionScroller: vi.fn(),
}));

/** A chunk-0 source point. */
function sourcePoint(ref: string, rule?: string) {
  return {
    id: ref,
    payload: {
      [FIELD_SOURCE]: ref,
      [FIELD_CHUNK_INDEX]: 0,
      ...(rule === undefined ? {} : { [FIELD_SOURCE_RULE]: rule }),
    },
  };
}

const POINTS = [
  sourcePoint('crm://1', 'crm'),
  sourcePoint('crm://2', 'crm'),
  sourcePoint('crm://3'),
];

/** Deps with a scroller over `points` and a queue that indexes. */
function setup(points = POINTS) {
  const logger = createMockLogger();
  const scrollPage = vi.fn(() => Promise.resolve({ points }));
  const openCollection = vi.fn(() => ({ scrollPage }));
  const processNow = vi.fn(() => Promise.resolve({ status: 'indexed' }));
  let settle: () => void = () => undefined;
  const settled = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        settle = resolve;
      }),
  );
  let stopped = false;
  const fileQueue = {
    drain: vi.fn(() => Promise.resolve()),
    isShuttingDown: vi.fn(() => stopped),
  };
  const config = {
    vectorStore: { url: 'http://q:6333', collectionName: 'new' },
  };
  const deps = stub<RestartFollowUpDeps>({
    getConfig: () => stub(config),
    processor: stub({}),
    logger: stub(logger),
    sourceQueue: { processNow: stub(processNow) },
    scanTracker: { whenComplete: settled },
    fileQueue,
    openCollection,
  });
  return {
    deps,
    logger,
    openCollection,
    processNow,
    settled,
    fileQueue,
    settle: () => {
      settle();
    },
    stop: () => {
      stopped = true;
    },
  };
}

describe('runRestartFollowUp', () => {
  beforeEach(() => {
    vi.mocked(executeReindex).mockReset().mockResolvedValue(stub({}));
  });

  it(
    'waits for the start to settle, then reindexes and carries the sources of the collection left',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'After a change of collection the source documents are missing from the new one.',
      },
    },
    async () => {
      const { deps, logger, openCollection, processNow, settle } = setup();
      const run = runRestartFollowUp(
        { reindex: 'rules', sourcesFrom: 'old' },
        deps,
      );
      await Promise.resolve();
      expect(executeReindex).not.toHaveBeenCalled();
      expect(openCollection).not.toHaveBeenCalled();
      settle();
      expect(await run).toBe(true);
      expect(executeReindex).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        {
          scope: 'rules',
        },
      );
      expect(openCollection).toHaveBeenCalledExactlyOnceWith('old');
      expect(processNow.mock.calls).toEqual(
        expect.arrayContaining([
          ['crm://1', 'crm', { force: true }],
          ['crm://2', 'crm', { force: true }],
        ]),
      );
      expect(processNow).toHaveBeenCalledTimes(2);
      expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
        { from: 'old', untargeted: 1 },
        expect.stringContaining('notify them again'),
      );
      expect(logger.info).toHaveBeenCalledWith(
        { from: 'old', indexed: 2, unchanged: 0, deleted: 0, failed: 0 },
        'Carried source documents into the new collection',
      );
    },
  );

  it(
    'a failed reindex is logged and the sources are still carried; a failed carry is logged',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A failed reindex after a restart leaves no trace.',
      },
    },
    async () => {
      const { deps, logger, openCollection, processNow, settle } = setup();
      vi.mocked(executeReindex).mockRejectedValueOnce(new Error('qdrant down'));
      openCollection.mockReturnValueOnce({
        scrollPage: vi.fn(() => Promise.reject(new Error('no collection'))),
      });
      const run = runRestartFollowUp(
        { reindex: 'issues', sourcesFrom: 'gone' },
        deps,
      );
      settle();
      await run;
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ scope: 'issues' }),
        'Config reindex deferred to the restart failed',
      );
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ from: 'gone' }),
        'Carrying source documents into the new collection failed',
      );
      expect(processNow).not.toHaveBeenCalled();
    },
  );
});
