/**
 * @module gitignore/watchPathOverrides
 * Builds the gitignore filter of a watch config: each `watch.paths` entry may override `watch.respectGitignore` for the files it matches. Reads the `.gitignore` files under the watch paths.
 */

import {
  normalizeWatchPaths,
  WATCH_DEFAULTS,
} from '@karmaniverous/jeeves-watcher-core';

import type { WatchConfig } from '../config/types';
import { resolveWatchPaths } from '../watcher/globToDir';
import { GitignoreFilter } from './index';

/**
 * The gitignore filter for a watch config. A file is exempt when any path
 * matching it (by the watcher's own glob rules) does not respect
 * `.gitignore`. Every path is still scanned for `.gitignore` files: an
 * exempt path's repository may hold files other paths match.
 *
 * @param watch - The watch paths and the inherited `respectGitignore`.
 * @returns The filter, or undefined when no path respects `.gitignore`.
 */
export function gitignoreFilterFor(
  watch: Pick<WatchConfig, 'paths' | 'respectGitignore'>,
): GitignoreFilter | undefined {
  const inherited = watch.respectGitignore ?? WATCH_DEFAULTS.respectGitignore;
  const entries = normalizeWatchPaths(watch.paths);
  const exempt = entries.filter(
    (entry) => !(entry.respectGitignore ?? inherited),
  );
  if (exempt.length === entries.length) return undefined;
  const pathsOf = (list: typeof entries) => list.map(({ path }) => path);
  return new GitignoreFilter(
    pathsOf(entries),
    exempt.length > 0 ? resolveWatchPaths(pathsOf(exempt)).matches : undefined,
  );
}
