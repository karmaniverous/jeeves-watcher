/**
 * Rollup config: the shared preset from `@karmaniverous/repo-tools`.
 * Dependencies are never bundled: `openclaw plugins install` installs them
 * alongside the plugin, so `dist` holds the plugin's own code only (D205).
 *
 * @module
 */
import { createRollupConfig } from '@karmaniverous/repo-tools/rollup';

export default createRollupConfig({ entries: { index: 'src/index.ts' } });
