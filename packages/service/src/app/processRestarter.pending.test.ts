/**
 * @module app/processRestarter.pending.test
 * A restart requested while the previous exit's record is still pending (its deferred work not done): the request's reindex comes first, the record's sources to carry win, and a dropped collection is warned of. Temp state dirs.
 */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import {
  createProcessRestarter,
  RESTART_RECORD_FILE,
} from './processRestarter';

const AT = new Date('2026-11-05T16:00:00.000Z');

describe('process restarter over a pending record', () => {
  let stateDir: string;
  let logger: ReturnType<typeof createMockLogger>;
  const recordPath = () => join(stateDir, RESTART_RECORD_FILE);

  beforeEach(() => {
    stateDir = mkdtempSync(join(tmpdir(), 'jeeves-watcher-restart-'));
    logger = createMockLogger();
  });

  afterEach(() => {
    rmSync(stateDir, { recursive: true, force: true });
  });

  /** Restart over a pending record holding `pending`; returns the new record. */
  function restartOver(
    pending: Record<string, string>,
    request: Record<string, string>,
  ): unknown {
    writeFileSync(
      recordPath(),
      JSON.stringify({
        cause: 'watch-config-changed',
        at: '2026-11-05T15:00:00.000Z',
        ...pending,
      }),
    );
    createProcessRestarter({
      stateDir,
      logger: () => logger as never,
      stop: () => new Promise(() => undefined),
      deadlineMs: 1_000,
      exit: vi.fn(),
      now: () => AT,
    }).restart({ cause: 'embedding-config-changed', ...request });
    return JSON.parse(readFileSync(recordPath(), 'utf8')) as unknown;
  }

  it('takes the request reindex first and the record sources first, warning of the dropped collection', () => {
    expect(
      restartOver(
        { reindex: 'rules', sourcesFrom: 'a' },
        { reindex: 'issues', sourcesFrom: 'b' },
      ),
    ).toEqual({
      cause: 'embedding-config-changed',
      at: AT.toISOString(),
      reindex: 'issues',
      sourcesFrom: 'a',
    });
    expect(logger.warn).toHaveBeenCalledWith(
      { carried: 'a', dropped: 'b' },
      expect.stringContaining('notify them again'),
    );
  });

  it.each([
    ['the record carries none', {}, { sourcesFrom: 'b' }, 'b'],
    [
      'the record carries the same',
      { sourcesFrom: 'b' },
      { sourcesFrom: 'b' },
      'b',
    ],
    ['the request carries none', { sourcesFrom: 'a' }, {}, 'a'],
  ])(
    'drops no collection when %s',
    (
      _,
      pending: Record<string, string>,
      request: Record<string, string>,
      kept,
    ) => {
      expect(restartOver(pending, request)).toEqual(
        expect.objectContaining({ sourcesFrom: kept }),
      );
      const dropWarnings = logger.warn.mock.calls.filter(
        ([fields]: unknown[]) =>
          typeof fields === 'object' && fields !== null && 'dropped' in fields,
      );
      expect(dropWarnings).toEqual([]);
    },
  );
});
