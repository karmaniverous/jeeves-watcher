/**
 * @module app/processRestarter
 * The app's exit for a service-manager restart (D196): log the cause, leave a restart record in the state directory, stop gracefully (with a hard deadline), then exit with `RESTART_EXIT_CODE`; at the next start, read the record, report it in `health.changeSource` (the app runs its deferred work) and clear it once its deferred work has run (at once when it has none). I/O: the record file, a timer, `process.exit`.
 */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import {
  configWatchReindexScopeSchema,
  restartCauseSchema,
} from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';
import { z } from 'zod';

import { normalizeError } from '../util/normalizeError';
import {
  type DeferredRestartWork,
  logRestart,
  type ProcessRestarter,
  RESTART_EXIT_CODE,
} from '../watcher/changeSource/restart';
import type { ChangeSourceHealthTracker } from '../watcher/ChangeSourceHealthTracker';
import {
  type RestartFollowUpDeps,
  runRestartFollowUp,
} from './restartFollowUp';

/** The restart record's file name under the state directory. */
export const RESTART_RECORD_FILE = 'restart.json';

/** What an exit for a restart leaves for the next process. */
const restartRecordSchema = z.object({
  cause: restartCauseSchema,
  at: z.string(),
  reindex: configWatchReindexScopeSchema.optional(),
  sourcesFrom: z.string().min(1).optional(),
});

/** The restart record (D196). */
export type RestartRecord = z.infer<typeof restartRecordSchema>;

/** What `createProcessRestarter` needs from the app. */
export interface ProcessRestarterDeps {
  /** The state directory (the record goes there). */
  stateDir: string;
  /** The app's logger, once it exists. */
  logger: () => pino.Logger | undefined;
  /** The app's graceful stop. */
  stop: () => Promise<void>;
  /**
   * The longest the graceful stop may take before the process exits
   * anyway: some stop steps (a hung `lstat` or git call) have no timeout.
   */
  deadlineMs: number;
  /** `process.exit` (tests). */
  exit?: (code: number) => void;
  /** The clock (tests). */
  now?: () => Date;
}

/**
 * The app's restarter. Only the first request exits; a later request that
 * carries deferred work the record lacks adds it to the record. `restart` returns at
 * once; the exit follows the graceful stop, or `deadlineMs`, whichever is
 * first, also when the stop fails. The deadline timer holds the process
 * open, so a stuck stop still exits with the restart code. Deferred
 * work from a record not yet cleared (a restart during the start that
 * read it) is carried into the new record.
 *
 * @param deps - State dir, logger, stop, deadline, exit.
 * @returns The restarter.
 */
export function createProcessRestarter(
  deps: ProcessRestarterDeps,
): ProcessRestarter {
  const exitOnce = once(deps.exit ?? ((code: number) => process.exit(code)));
  const now = deps.now ?? (() => new Date());
  let record: RestartRecord | undefined;
  const write = () => {
    try {
      mkdirSync(deps.stateDir, { recursive: true });
      writeFileSync(
        join(deps.stateDir, RESTART_RECORD_FILE),
        JSON.stringify(record),
      );
    } catch (error) {
      deps
        .logger()
        ?.error(
          { err: normalizeError(error) },
          'Could not write the restart record',
        );
    }
  };
  return {
    restart: (request) => {
      if (record) {
        const merged = { ...record, ...mergeDeferred(record, request) };
        if (!isDeepStrictEqual(merged, record)) {
          record = merged;
          write();
        }
        return;
      }
      const logger = deps.logger();
      if (logger) logRestart(logger, request);
      // A record still on disk was left by the exit this process started
      // after and is not done yet: keep its deferred work.
      record = {
        cause: request.cause,
        at: now().toISOString(),
        ...mergeDeferred(request, pendingRecord(deps.stateDir) ?? {}),
      };
      write();
      const deadline = setTimeout(() => {
        logger?.error(
          { deadlineMs: deps.deadlineMs },
          'Graceful stop before the restart did not finish in time; exiting',
        );
        exitOnce(RESTART_EXIT_CODE);
      }, deps.deadlineMs);
      void deps
        .stop()
        .catch((error: unknown) => {
          logger?.error(
            { err: normalizeError(error) },
            'Graceful stop before the restart failed',
          );
        })
        .finally(() => {
          clearTimeout(deadline);
          exitOnce(RESTART_EXIT_CODE);
        });
    },
  };
}

/** The record still on disk, if any. */
function pendingRecord(stateDir: string): RestartRecord | undefined {
  try {
    const text = readFileSync(join(stateDir, RESTART_RECORD_FILE), 'utf8');
    return restartRecordSchema.parse(JSON.parse(text));
  } catch {
    return undefined;
  }
}

/**
 * Deferred work of two requests: each item from the first, else the
 * second. Pure.
 *
 * @param first - The request that wins.
 * @param second - The fallback.
 * @returns The defined items.
 */
function mergeDeferred(
  first: DeferredRestartWork,
  second: DeferredRestartWork,
): DeferredRestartWork {
  const reindex = first.reindex ?? second.reindex;
  const sourcesFrom = first.sourcesFrom ?? second.sourcesFrom;
  return {
    ...(reindex === undefined ? {} : { reindex }),
    ...(sourcesFrom === undefined ? {} : { sourcesFrom }),
  };
}

/** Wrap `exit` so only its first call goes through. */
function once(exit: (code: number) => void): (code: number) => void {
  let done = false;
  return (code) => {
    if (done) return;
    done = true;
    exit(code);
  };
}

/**
 * Read the record an exit for a restart left (D196). A missing file is the
 * normal case; an unreadable one is logged and removed.
 *
 * @param stateDir - The state directory.
 * @param logger - Where an unreadable record is reported.
 * @returns The record, or undefined.
 */
export function readRestartRecord(
  stateDir: string,
  logger: pino.Logger,
): RestartRecord | undefined {
  const path = join(stateDir, RESTART_RECORD_FILE);
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
  try {
    return restartRecordSchema.parse(JSON.parse(text));
  } catch (error) {
    rmSync(path, { force: true });
    logger.warn(
      { err: normalizeError(error) },
      'Ignored an unreadable restart record',
    );
    return undefined;
  }
}

/**
 * Remove the record once its deferred work has run, so a refused
 * start keeps it for the next one. A newer record (this process already
 * asked for another restart) is kept.
 *
 * @param stateDir - The state directory.
 * @param taken - The record the start read.
 */
export function clearRestartRecord(
  stateDir: string,
  taken: RestartRecord,
): void {
  const path = join(stateDir, RESTART_RECORD_FILE);
  try {
    const current = JSON.parse(readFileSync(path, 'utf8')) as RestartRecord;
    if (current.at !== taken.at || current.cause !== taken.cause) return;
  } catch {
    return;
  }
  rmSync(path, { force: true });
}

/**
 * At start: read the record an exit for a restart left (D196), log it and
 * report its cause in `health.changeSource`. The caller clears it with
 * {@link clearRestartRecord} once the start succeeded.
 *
 * @param stateDir - The state directory.
 * @param logger - Where it is logged.
 * @param health - The app's change-source health.
 * @returns The record (its `reindex` is the caller's to run), or undefined.
 */
export function resumeAfterRestart(
  stateDir: string,
  logger: pino.Logger,
  health: Pick<ChangeSourceHealthTracker, 'recordRestart'>,
): RestartRecord | undefined {
  const restart = readRestartRecord(stateDir, logger);
  if (restart) {
    health.recordRestart(restart);
    logger.info(
      {
        cause: restart.cause,
        at: restart.at,
        reindex: restart.reindex,
        sourcesFrom: restart.sourcesFrom,
      },
      'Started after an exit for a restart (D196)',
    );
  }
  return restart;
}

/**
 * After a start that read a restart record succeeded: run its deferred
 * work (a config reindex, source documents carried from the collection
 * left) in the background once the start has settled, and clear the
 * record when that work has run to the end, so a crash, a stop or another
 * restart before then leaves it for the next start. A record with no
 * deferred work is cleared at once.
 *
 * @param stateDir - The state directory.
 * @param restart - The record the start read.
 * @param deps - Live config, processor, queues, logger, stores and the
 *   initial scan.
 */
export function completeRestart(
  stateDir: string,
  restart: RestartRecord,
  deps: RestartFollowUpDeps,
): void {
  if (restart.reindex === undefined && restart.sourcesFrom === undefined) {
    clearRestartRecord(stateDir, restart);
    return;
  }
  void runRestartFollowUp(restart, deps).then(
    (done) => {
      if (done) clearRestartRecord(stateDir, restart);
      else
        deps.logger.info(
          'Stopped before the deferred restart work finished; the next start resumes it',
        );
    },
    (error: unknown) => {
      deps.logger.error(
        { err: normalizeError(error) },
        'Deferred restart work failed; the next start resumes it',
      );
    },
  );
}
