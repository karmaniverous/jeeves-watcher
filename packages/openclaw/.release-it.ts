/**
 * release-it config: the shared preset from `@karmaniverous/repo-tools`, for
 * the kinds this package has. Seeded once; this file is the repo's to change.
 *
 * @module
 */
import { createReleaseItConfig } from '@karmaniverous/repo-tools/release-it';

export default createReleaseItConfig({
  cwd: import.meta.dirname,
  // Imported at runtime: the release stops if package.json doesn't list both.
  siblings: [
    '@karmaniverous/jeeves-watcher-core',
    '@karmaniverous/jeeves-watcher-sdk',
  ],
});
