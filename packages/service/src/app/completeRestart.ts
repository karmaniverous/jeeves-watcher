/**
 * @module app/completeRestart
 * After a start that read a restart record (D196): run its deferred work in the background through the follow-up and clear the record once that work has run to the end, at once when it has none. I/O: the record file, through the follow-up Qdrant and callbacks.
 */

import { normalizeError } from '../util/normalizeError';
import { clearRestartRecord, type RestartRecord } from './processRestarter';
import {
  type RestartFollowUpDeps,
  runRestartFollowUp,
} from './restartFollowUp';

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
