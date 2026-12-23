/**
 * Rollup config: the shared preset from `@karmaniverous/repo-tools`, for the
 * library and the `jeeves-watcher` command. Dependencies are never bundled.
 *
 * @module
 */
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

export default createRollupConfig({
  entries: { index: 'src/index.ts' },
  bin: { 'jeeves-watcher': 'src/cli/jeeves-watcher/index.ts' },
});
