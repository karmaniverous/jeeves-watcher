/**
 * @module watcher/pathFilter
 * `FileSystemWatcher`'s own event filters: each root's `.git` (D152), the watch globs and gitignore (with the `.gitignore` change hook). Pure apart from the gitignore filter's file reads.
 */

import type pino from 'pino';

import type { GitignoreFilter } from '../gitignore';
import type { WatchRoots } from './roots';

/**
 * The filters every event passes before it reaches the inventory or the
 * queue (`watch.ignored` prunes earlier, in the source and the walk).
 */
export class WatchFilter {
  /**
   * @param globMatches - Whether a path matches the watch globs.
   * @param roots - The watch roots (for their `.git` directories).
   * @param logger - Logger.
   * @param gitignoreFilter - Gitignore filter, when any path respects `.gitignore`.
   * @param noteAccepted - Told of each path the gitignore filter lets through.
   */
  constructor(
    readonly globMatches: (path: string) => boolean,
    private readonly roots: WatchRoots,
    private readonly logger: pino.Logger,
    private readonly gitignoreFilter?: GitignoreFilter,
    private readonly noteAccepted?: (path: string) => void,
  ) {}

  /** Whether `path` is under a root's `.git` (D152), whatever the config. */
  isRootGit(path: string): boolean {
    return this.roots.isRootGit(path);
  }

  /** Whether `path` is gitignored (and so skipped). */
  isGitignored(path: string): boolean {
    if (this.gitignoreFilter?.isIgnored(path)) {
      this.logger.debug({ path }, 'Skipping gitignored file');
      return true;
    }
    this.noteAccepted?.(path);
    return false;
  }

  /**
   * If `path` is a `.gitignore`, re-parse it.
   *
   * @returns True when the gitignore filter was refreshed.
   */
  noteGitignoreChange(path: string): boolean {
    if (!this.gitignoreFilter || !path.endsWith('.gitignore')) return false;
    this.logger.info({ path }, 'Gitignore file changed, refreshing filter');
    this.gitignoreFilter.invalidate(path);
    return true;
  }
}
