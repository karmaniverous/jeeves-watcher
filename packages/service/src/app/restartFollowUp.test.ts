/**
 * @module app/restartFollowUp.test
 * A restart's deferred work (0.24.0 Design 10): nothing runs before the start has settled; the deferred reindex runs, then the source documents of the collection left are re-retrieved into the new one (forced, through the notify queue), with logs for documents without a rule and for failures, which never stop the other item. Fake scroller and queue, mocked reindex.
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
  const config = {
    vectorStore: { url: 'http://q:6333', collectionName: 'new' },
  };
  const deps = {
    getConfig: () => config,
    processor: {},
    logger,
    sourceQueue: { processNow },
    settled,
    openCollection,
  } as unknown as RestartFollowUpDeps;
  return {
    deps,
    logger,
    openCollection,
    processNow,
    settled,
    settle: () => {
      settle();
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
    await runRestartFollowUp({}, deps);
    expect(settled).not.toHaveBeenCalled();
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
    await run;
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

  it('carries nothing without a notify queue, and nothing from an empty collection', async () => {
    const empty = setup([]);
    const run = runRestartFollowUp({ sourcesFrom: 'old' }, empty.deps);
    empty.settle();
    await run;
    expect(empty.logger.info).not.toHaveBeenCalled();

    const { deps, openCollection, settle } = setup();
    const noQueue = { ...deps, sourceQueue: undefined };
    const run2 = runRestartFollowUp({ sourcesFrom: 'old' }, noQueue);
    settle();
    await run2;
    expect(openCollection).not.toHaveBeenCalled();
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
