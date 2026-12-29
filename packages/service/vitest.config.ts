/**
 * Vitest config: the shared preset from `@karmaniverous/repo-tools`, testing
 * against the other packages' source, with the service's test projects.
 *
 * @module
 */
import { fileURLToPath } from 'node:url';

import { createVitestConfig } from '@karmaniverous/repo-tools/vitest';

/*
 * Test projects. `npm test` runs `unit`, then `io`.
 * - io: every test bound by real git or a real Qdrant, few at a time.
 * - unit: the rest, fully parallel.
 * Globs are relative to this package.
 */

/**
 * Tests bound by real git or a real Qdrant. Rule: a test that spawns git (a
 * temp repository, `VcsManager`, the VCS API) or uses the Qdrant harness is
 * matched here. Under a full parallel run their subprocess and HTTP calls
 * queued behind CPU-bound files and timed out on a desktop.
 */
const IO_TESTS = [
  // Qdrant: the integration suites and the harness's own tests.
  'src/test/**/*integration*.test.ts',
  'src/test/harness/*.test.ts',
  // git: the VCS layer on real temp repositories.
  'src/vcs/**/*.test.ts',
  'src/test/git.test.ts',
  // git: the VCS API handlers over a real repository.
  'src/api/catalog/vcs*.test.ts',
  // git: the app over a real repository.
  'src/app/startup.vcs.test.ts',
  // git: a real repository at a watched root.
  'src/watcher/FileSystemWatcher.git.test.ts',
];

/**
 * Concurrent `io` files. Measured 2026-11-07 on an 8-core Windows host: 1
 * worker 451 s, 2 workers 230 s, 4 workers 136 s; the size-cap git test took
 * 2.7 s under the old fully parallel run, 1.5 s alone, 1.9 s at 4 workers.
 */
const IO_MAX_WORKERS = 4;

export default createVitestConfig({
  root: import.meta.dirname,
  resolve: {
    // Test against workspace source, never build output (dist/).
    alias: {
      '@karmaniverous/jeeves-watcher-core': fileURLToPath(
        new URL('../core/src/index.ts', import.meta.url),
      ),
      // The CLI and the SDK end-to-end tests import the SDK.
      '@karmaniverous/jeeves-watcher-sdk': fileURLToPath(
        new URL('../sdk/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    // The console output of a passing test is noise; a failing test's is shown.
    silent: 'passed-only',
    globalSetup: ['./src/test/globalSetup.ts'],
    setupFiles: ['./src/test/setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          exclude: IO_TESTS,
        },
      },
      {
        // IO_TESTS: few files at once, and `npm test` runs them after
        // `unit`, so they never queue behind the CPU-bound unit files.
        extends: true,
        test: {
          name: 'io',
          include: IO_TESTS,
          maxWorkers: IO_MAX_WORKERS,
          // A plain `vitest run` (all projects) also runs unit, then io.
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
