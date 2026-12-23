/**
 * @module gitignore/nodeModulesWarning.test
 * `nodeModulesWarning`: one warning per opted-out path that takes in a `node_modules` folder its glob does not name; none for named folders, unmarked paths or paths the glob misses.
 */

import type { WatchPathEntry } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { nodeModulesWarning } from './nodeModulesWarning';

/** Run the check over `files`; returns each warning's fields. */
function warnings(paths: WatchPathEntry[], files: string[]): unknown[] {
  const warn = vi.fn();
  const check = nodeModulesWarning(paths, { warn } as unknown as pino.Logger);
  for (const file of files) check?.(file);
  return warn.mock.calls.map(([fields]) => fields as unknown);
}

const optOut = (path: string) => ({ path, respectGitignore: false });

describe('nodeModulesWarning', () => {
  it('warns once per path, with an example', () => {
    const files = ['/r/a.md', '/r/node_modules/x/b.md', '/r/node_modules/c.md'];
    expect(
      warnings([optOut('/r/**/*.md'), optOut('/r/**'), '/r/**'], files),
    ).toEqual([
      { watchPath: '/r/**/*.md', example: '/r/node_modules/x/b.md' },
      { watchPath: '/r/**', example: '/r/node_modules/x/b.md' },
    ]);
  });

  it('accepts the folder the path names, not one nested in it', () => {
    const path = optOut('/r/node_modules/core/**');
    expect(warnings([path], ['/r/node_modules/core/g.md'])).toEqual([]);
    const nested = '/r/node_modules/core/node_modules/dep/d.md';
    expect(warnings([path], [nested])).toEqual([
      { watchPath: path.path, example: nested },
    ]);
  });

  it('ignores files the opted-out path does not match', () => {
    expect(
      warnings([optOut('/r/docs/**'), '/r/**'], ['/r/node_modules/x.md']),
    ).toEqual([]);
  });

  it('is off when no path is marked respectGitignore: false', () => {
    const logger = pino({ level: 'silent' });
    expect(
      nodeModulesWarning(
        ['/r/**', { path: '/s/**' }, { path: '/t/**', respectGitignore: true }],
        logger,
      ),
    ).toBeUndefined();
  });
});
