/**
 * @module test/wire/afterBaseline
 * The part of the wire stubs that needs service modules newer than the 0.20.0 baseline. `scripts/capture-wire-0.20.0.ts` puts `afterBaseline.standIn.ts` in its place in the 0.20.0 checkout, so import such a module here, never elsewhere in the recording harness. Pure.
 */

import { DocumentLockTimeoutError } from '../../processor/DocumentLocks';
import { ChangeSourceHealthTracker } from '../../watcher/ChangeSourceHealthTracker';
import { IndexCheckHealthTracker } from '../../watcher/indexCheck/IndexCheckHealthTracker';

/**
 * What a source metadata update throws when its document lock stays busy
 * (D118).
 *
 * @returns The error.
 */
export const documentBusyError = (): Error =>
  new DocumentLockTimeoutError('app://chat/1', 'metadata', 10_000);

/**
 * The `createApiServer` options that 0.20.0 doesn't have.
 *
 * @returns The options.
 */
export const optionsAfterBaseline = (): Record<string, unknown> => ({
  changeSourceHealth: new ChangeSourceHealthTracker(),
  indexCheckHealth: new IndexCheckHealthTracker(),
});
