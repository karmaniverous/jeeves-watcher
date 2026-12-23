/**
 * @module gitignore/nodeModulesWarning
 * Warns once per watch path that opts out of `.gitignore` (`respectGitignore: false`) when it takes in a file under a `node_modules` folder its glob does not name. Logs; no other I/O.
 */

import {
  normalizeWatchPaths,
  type WatchPathEntry,
} from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import { normalizeSlashes } from '../util/normalizeSlashes';
import { resolveWatchPaths } from '../watcher/globToDir';

/**
 * How many of a path's (or glob's) segments are `node_modules`. A glob names
 * the folder only as a whole segment, not inside braces or an extglob.
 */
function countNodeModules(path: string): number {
  return normalizeSlashes(path)
    .split('/')
    .filter((segment) => segment.toLowerCase() === 'node_modules').length;
}

/**
 * Build the check for the paths the watcher accepts (so `watch.ignored`
 * has already had its say).
 *
 * @param paths - The `watch.paths` entries.
 * @param logger - Receives the warnings.
 * @returns The check, or undefined when no path opts out.
 */
export function nodeModulesWarning(
  paths: WatchPathEntry[],
  logger: pino.Logger,
): ((path: string) => void) | undefined {
  const pending = new Set(
    normalizeWatchPaths(paths)
      .filter(({ respectGitignore }) => respectGitignore === false)
      .map(({ path }) => ({
        watchPath: path,
        named: countNodeModules(path),
        matches: resolveWatchPaths([path]).matches,
      })),
  );
  if (pending.size === 0) return undefined;

  return (path) => {
    if (pending.size === 0) return;
    const found = countNodeModules(path);
    if (found === 0) return;
    for (const entry of pending) {
      if (found <= entry.named || !entry.matches(path)) continue;
      pending.delete(entry);
      logger.warn(
        { watchPath: entry.watchPath, example: path },
        'A watch path with respectGitignore: false takes in files under a node_modules folder it does not name; narrow the path or add the folder to watch.ignored',
      );
    }
  };
}
