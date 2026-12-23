/**
 * @module vcs/types
 * Shared types for the VCS subsystem.
 */

/** Metadata for a pending reversion to include in the commit message. */
export interface PendingReversion {
  /** Glob of the revert request. */
  glob: string;
  /** Version the files were restored from, as requested. */
  commit: string;
  /** Absolute paths of the files written. */
  paths: string[];
}

/** Push error record for status reporting. */
export interface PushError {
  /** ISO 8601 time of the failed push. */
  timestamp: string;
  /** Why it failed, without credentials. */
  message: string;
}
