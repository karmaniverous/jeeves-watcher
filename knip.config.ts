/**
 * knip config: the shared preset from `@karmaniverous/repo-tools`, with an
 * entry and a project for every workspace. Seeded once; this file is the
 * repo's to change.
 *
 * @module
 */
import { createKnipConfig } from '@karmaniverous/repo-tools/knip';

export default createKnipConfig({
  root: import.meta.dirname,
  overrides: {
    // Run by hand, as the configuration guide says.
    '.': { entry: ['scripts/corpus-survey.mjs'] },
    'packages/service': {
      // PlantUML is installed on the machine that renders the diagrams.
      ignoreBinaries: ['plantuml'],
    },
  },
});
