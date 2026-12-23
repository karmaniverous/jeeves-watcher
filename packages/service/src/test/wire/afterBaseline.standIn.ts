/**
 * @module test/wire/afterBaseline.standIn
 * What `scripts/capture-wire-0.20.0.ts` uses as `afterBaseline.ts` in the 0.20.0 checkout, which has no document locks and no health trackers. Pure.
 */

import type * as AfterBaseline from './afterBaseline';

export const documentBusyError: typeof AfterBaseline.documentBusyError = () =>
  new Error('0.20.0 has no document locks: no baseline scenario may use them');

export const optionsAfterBaseline: typeof AfterBaseline.optionsAfterBaseline =
  () => ({});
