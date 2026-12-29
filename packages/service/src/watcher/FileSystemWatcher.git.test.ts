import { execFileSync } from 'node:child_process';

import { afterEach, describe, expect, it } from 'vitest';

import { waitFor } from '../test/waitFor';
import {
  startWatcherHarness,
  type WatcherHarness,
} from '../test/watcherHarness';

let harness: WatcherHarness | undefined;

afterEach(async () => {
  await harness?.close();
  harness = undefined;
});

/** Run git in `cwd` with a fixed identity. */
function git(cwd: string, ...args: string[]): void {
  execFileSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@t',
      '-c',
      'commit.gpgsign=false',
      ...args,
    ],
    { cwd, stdio: 'ignore' },
  );
}

describe("FileSystemWatcher and the root's .git (D152)", () => {
  it(
    'reports no event under the root .git, initial or live',
    {
      meta: {
        harm: 'unwanted-run',
        catches: 'Each commit is seen as a change and starts the next one.',
      },
    },
    async () => {
      harness = await startWatcherHarness({
        files: { 'a.md': 'a' },
        before: (root) => {
          git(root, 'init', '-q');
          git(root, 'add', '-A');
          git(root, 'commit', '-q', '-m', 'one');
        },
      });
      const root = harness.root;
      await harness.write('b.md', 'b');
      git(root, 'add', '-A');
      git(root, 'commit', '-q', '-m', 'two');
      await waitFor(() => harness!.seen().includes('create:b.md'));
      await new Promise((resolve) => setTimeout(resolve, 500));
      expect(harness.seen().filter((s) => s.includes('.git/'))).toEqual([]);
      expect(harness.seen()).toEqual(['create:a.md', 'create:b.md']);
    },
  );
});
