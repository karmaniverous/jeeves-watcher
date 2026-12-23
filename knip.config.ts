/**
 * knip config: the shared preset from `@karmaniverous/repo-tools`, with an
 * entry and a project for every workspace. Seeded once; this file is the
 * repo's to change.
 *
 * @module
 */
import { createKnipConfig } from '@karmaniverous/repo-tools/knip';

/** The scripts beside `src/`, checked like it. */
const scripts = { project: ['scripts/**/*.ts'] };

export default createKnipConfig({
  root: import.meta.dirname,
  overrides: {
    'packages/core': scripts,
    'packages/openclaw': scripts,
    'packages/service': {
      ...scripts,
      entry: [
        // Loaded by scripts/capture-wire-0.20.0.ts, in another checkout.
        'vitest.wire-record.config.mts',
        'src/test/wire/*.record.ts',
      ],
      // PlantUML is installed on the machine that renders the diagrams, and
      // reg is Windows' own.
      ignoreBinaries: ['plantuml', 'reg'],
    },
  },
});
