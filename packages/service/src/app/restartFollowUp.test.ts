/**
 * @module app/restartFollowUp.test
 * A restart's deferred work (0.24.0 Design 10): nothing runs before the start has settled, nor once the app is stopping (reported unfinished); the deferred reindex runs, then the source documents of the collection left are re-retrieved into the new one (forced, through the notify queue), with logs for documents without a rule and for failures, which never stop the other item. Fake scroller and queue, mocked reindex.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { executeReindex } from '../api/executeReindex';
import {
  FIELD_CHUNK_INDEX,
  FIELD_SOURCE,
  FIELD_SOURCE_RULE,
} from '../processor/payloadFields';
import { createMockLogger } from '../test/parcelStub';
import { collectionScroller } from '../vectorStore/collectionScroller';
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
  const deps = {
    getConfig: () => config,
    processor: {},
    logger,
    sourceQueue: { processNow },
    scanTracker: { whenComplete: settled },
    fileQueue,
    openCollection,
  } as unknown as RestartFollowUpDeps;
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
    vi.mocked(executeReindex)
      .mockReset()
      .mockResolvedValue(undefined as never);
  });

  it('does nothing, not even waiting, without deferred work', async () => {
    const { deps, settled } = setup();
    expect(await runRestartFollowUp({}, deps)).toBe(true);
    expect(settled).not.toHaveBeenCalled();
  });

  it('runs nothing when the app stopped before the start settled, reporting it unfinished', async () => {
    const { deps, fileQueue, openCollection, settle, stop } = setup();
    const run = runRestartFollowUp(
      { reindex: 'rules', sourcesFrom: 'old' },
      deps,
    );
    stop();
    settle();
    expect(await run).toBe(false);
    expect(fileQueue.drain).toHaveBeenCalledOnce();
    expect(executeReindex).not.toHaveBeenCalled();
    expect(openCollection).not.toHaveBeenCalled();
  });

  it('runs nothing when the drain it waited on was the shutdown draining the queue', async () => {
    const { deps, fileQueue, openCollection, settle, stop } = setup();
    fileQueue.drain.mockImplementationOnce(() => {
      stop();
      return Promise.resolve();
    });
    const run = runRestartFollowUp(
      { reindex: 'rules', sourcesFrom: 'old' },
      deps,
    );
    settle();
    expect(await run).toBe(false);
    expect(executeReindex).not.toHaveBeenCalled();
    expect(openCollection).not.toHaveBeenCalled();
  });

  it('carries nothing from the collection in use (a reload back to it)', async () => {
    const { deps, logger, openCollection, settle } = setup();
    const run = runRestartFollowUp({ sourcesFrom: 'new' }, deps);
    settle();
    expect(await run).toBe(true);
    expect(openCollection).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      { from: 'new' },
      expect.stringContaining('already in the collection in use'),
    );
  });

  it('carries no sources once the app stopped during the reindex', async () => {
    const { deps, openCollection, settle, stop } = setup();
    vi.mocked(executeReindex).mockImplementationOnce(() => {
      stop();
      return Promise.resolve(undefined as never);
    });
    const run = runRestartFollowUp(
      { reindex: 'rules', sourcesFrom: 'old' },
      deps,
    );
    settle();
    expect(await run).toBe(false);
    expect(executeReindex).toHaveBeenCalledOnce();
    expect(openCollection).not.toHaveBeenCalled();
  });

  it('waits for the start to settle, then reindexes and carries the sources of the collection left', async () => {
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
    expect(executeReindex).toHaveBeenCalledExactlyOnceWith(expect.anything(), {
      scope: 'rules',
    });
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
  });

  it('lists the documents that failed', async () => {
    const { deps, logger, processNow, settle } = setup(POINTS.slice(0, 1));
    processNow.mockResolvedValueOnce({ status: 'failed' });
    const run = runRestartFollowUp({ sourcesFrom: 'old' }, deps);
    settle();
    await run;
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ failed: ['crm://1'] }),
      'Carried source documents into the new collection',
    );
  });

  it('a failed reindex is logged and the sources are still carried; a failed carry is logged', async () => {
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
  });

  it('carries nothing without a notify queue, and nothing from an empty collection, saying so', async () => {
    const empty = setup([]);
    const run = runRestartFollowUp({ sourcesFrom: 'old' }, empty.deps);
    empty.settle();
    expect(await run).toBe(true);
    expect(empty.logger.info).toHaveBeenCalledExactlyOnceWith(
      { from: 'old' },
      'No source documents to carry over',
    );

    const { deps, logger, openCollection, settle } = setup();
    const noQueue = { ...deps, sourceQueue: undefined };
    const run2 = runRestartFollowUp({ sourcesFrom: 'old' }, noQueue);
    settle();
    await run2;
    expect(openCollection).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      { from: 'old' },
      'No source queue: no source documents to carry over',
    );
  });

  it('reads the collection left on the configured Qdrant by default', async () => {
    const { deps, settle } = setup([]);
    const scrollPage = vi.fn(() => Promise.resolve({ points: [] }));
    vi.mocked(collectionScroller).mockReturnValue({ scrollPage });
    const run = runRestartFollowUp(
      { sourcesFrom: 'old' },
      { ...deps, openCollection: undefined },
    );
    settle();
    await run;
    expect(collectionScroller).toHaveBeenCalledExactlyOnceWith(
      { url: 'http://q:6333', collectionName: 'new' },
      'old',
    );
    expect(scrollPage).toHaveBeenCalled();
  });
});
