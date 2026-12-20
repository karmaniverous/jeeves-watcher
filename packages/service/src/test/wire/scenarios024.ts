/**
 * @module test/wire/scenarios024
 * Wire scenarios new in 0.24.0 (#320): `excludeVcsPath` over the untrack threshold without `userConfirmed` (the 428 `WATCHER_CONFIRMATION_REQUIRED`) and its `dryRun` preview. Their expected records live in the error overlay beside the 0.22.0 scenarios. Writes temp files in a setup; no assertions.
 */

import type { WireScenario } from './scenarios';
import { stageBulkFiles, WIRE_SCENARIOS_022 } from './scenarios022';

/** Every scenario new in 0.24.0, in run order. */
export const WIRE_SCENARIOS_024: readonly WireScenario[] = [
  {
    name: 'vcsExclude confirmation required',
    method: 'POST',
    url: '/vcs/exclude',
    payload: { glob: '{root}/bulk/**' },
    setup: stageBulkFiles,
  },
  {
    name: 'vcsExclude dry run',
    method: 'POST',
    url: '/vcs/exclude',
    payload: { glob: '{root}/bulk/**', dryRun: true },
    setup: stageBulkFiles,
  },
];

/** The scenarios only the error overlay records: 0.22.0's, then 0.24.0's. */
export const OVERLAY_SCENARIOS: readonly WireScenario[] = [
  ...WIRE_SCENARIOS_022,
  ...WIRE_SCENARIOS_024,
];
