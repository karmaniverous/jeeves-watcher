/**
 * Capture the 0.20.0 wire baseline (spec Design 2, D143).
 *
 * Checks tag `service/0.20.0` out into a temporary git worktree, installs it,
 * copies the current wire harness (`src/test/wire/*`) and the recording config
 * into it, records every wire scenario against the 0.20.0 server, and writes
 * the records to `src/test/wire/wire-0.20.0.json`. The worktree is removed
 * afterwards, whether or not the capture succeeds.
 *
 * Usage (from packages/service): node scripts/capture-wire-0.20.0.ts [--tag <tag>] [--out <path>]
 *
 * The harness must stay portable to the tag: it may only import service
 * modules that already exist there. What needs newer ones is in
 * `afterBaseline.ts`, which `afterBaseline.standIn.ts` replaces in the
 * worktree; `portability.test.ts` checks the rest.
 */

import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const repo = resolve(pkg, '..', '..');

const { values } = parseArgs({
  options: {
    tag: { type: 'string', default: 'service/0.20.0' },
    out: {
      type: 'string',
      default: join(pkg, 'src', 'test', 'wire', 'wire-0.20.0.json'),
    },
  },
});
const out = resolve(values.out);

/**
 * Run a command, inheriting stdio; `shell` lets npm/npx resolve on Windows.
 *
 * @param cmd - Executable.
 * @param args - Arguments.
 * @param cwd - Working directory.
 * @param env - Extra environment variables.
 */
const run = (
  cmd: string,
  args: string[],
  cwd: string,
  env: Record<string, string> = {},
): Buffer =>
  execFileSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...env },
  });

const worktree = mkdtempSync(join(tmpdir(), 'jeeves-watcher-wire-capture-'));
process.stdout.write(
  `capture: ${values.tag} -> ${out}\nworktree: ${worktree}\n`,
);
run('git', ['worktree', 'add', '--detach', worktree, values.tag], repo);
try {
  run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund'], worktree);

  const wireSrc = join(pkg, 'src', 'test', 'wire');
  const wireDst = join(worktree, 'packages', 'service', 'src', 'test', 'wire');
  mkdirSync(wireDst, { recursive: true });
  for (const name of readdirSync(wireSrc)) {
    if (name.endsWith('.ts') && !name.endsWith('.test.ts')) {
      copyFileSync(join(wireSrc, name), join(wireDst, name));
    }
  }
  copyFileSync(
    join(wireSrc, 'afterBaseline.standIn.ts'),
    join(wireDst, 'afterBaseline.ts'),
  );
  copyFileSync(
    join(pkg, 'vitest.wire-record.config.mts'),
    join(worktree, 'packages', 'service', 'vitest.wire-record.config.mts'),
  );

  run(
    'npx',
    ['vitest', 'run', '--config', 'vitest.wire-record.config.mts'],
    join(worktree, 'packages', 'service'),
    { WIRE_RECORD: out, QDRANT_URL: '' },
  );
  const records = JSON.parse(readFileSync(out, 'utf8')) as object;
  process.stdout.write(
    `capture: wrote ${String(Object.keys(records).length)} records\n`,
  );
} finally {
  run('git', ['worktree', 'remove', '--force', worktree], repo);
}
