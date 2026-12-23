/**
 * @module schemas/vcs
 * VCS (version control system) configuration schema for git-backed content versioning.
 */

import { z } from 'zod';

import { byteSizeSchema } from './byteSize.js';
import { vcsCommitMessageConfigSchema } from './vcsCommitMessage.js';

export {
  type VcsCommitMessageConfig,
  vcsCommitMessageConfigSchema,
} from './vcsCommitMessage.js';

/**
 * VCS retention policy configuration.
 */
export const vcsRetentionConfigSchema = z.object({
  /** Maximum age in days for retained versions. */
  maxAgeDays: z
    .number()
    .int()
    .min(1)
    .default(30)
    .describe('Maximum age in days for retained versions. Default: 30.'),
  /** Most commits to retain per root, whichever files they touch. */
  maxVersions: z
    .number()
    .int()
    .min(1)
    .default(100)
    .describe(
      'Maximum number of commits to retain per root; older ones are squashed. Default: 100.',
    ),
  /** Cron expression for squash schedule. */
  squashCron: z
    .string()
    .default('0 0 * * *')
    .describe(
      'Cron expression for squash schedule. Default: "0 0 * * *" (daily at midnight).',
    ),
});

/** VCS retention policy configuration. */
export type VcsRetentionConfig = z.infer<typeof vcsRetentionConfigSchema>;

/**
 * Git commit author identity configuration.
 */
export const vcsAuthorConfigSchema = z.object({
  /** Author name for git commits. */
  name: z
    .string()
    .min(1)
    .default('jeeves-watcher')
    .describe('Author name for git commits. Default: "jeeves-watcher".'),
  /** Author email for git commits. */
  email: z
    .string()
    .min(1)
    .default('watcher@localhost')
    .describe('Author email for git commits. Default: "watcher@localhost".'),
});

/** Git commit author identity configuration. */
export type VcsAuthorConfig = z.infer<typeof vcsAuthorConfigSchema>;

/**
 * Root-level VCS configuration.
 */
export const vcsConfigSchema = z.object({
  /** Whether VCS is enabled globally. */
  enabled: z
    .boolean()
    .default(false)
    .describe(
      'Enable git-backed version control of watched content. Default: false.',
    ),
  /** Git commit author identity. Set per-repo during init. */
  author: vcsAuthorConfigSchema
    .optional()
    .describe(
      'Git commit author identity. Set per-repo during init. Defaults: name="jeeves-watcher", email="watcher@localhost".',
    ),
  /** Throttle interval in milliseconds for batching commits. */
  commitThrottleMs: z
    .number()
    .int()
    .min(1000)
    .default(30000)
    .describe(
      'Throttle interval in milliseconds for batching commits. Default: 30000.',
    ),
  /** Maximum number of files per commit batch. */
  maxBatchSize: z
    .number()
    .int()
    .min(1)
    .default(1000)
    .describe('Maximum number of files per commit batch. Default: 1000.'),
  /** Commit message generation configuration. */
  commitMessage: vcsCommitMessageConfigSchema
    .optional()
    .describe('AI-generated commit message configuration.'),
  /** Retention policy configuration. */
  retention: vcsRetentionConfigSchema
    .optional()
    .describe('Version retention policy configuration.'),
  /** Default git access token for all roots. Supports env var substitution. */
  defaultAccessToken: z
    .string()
    .optional()
    .describe(
      'Default git access token for all roots. Supports env var substitution (e.g., "${GIT_TOKEN}").',
    ),
  /** Age in ms after which an index.lock is considered stale and force-removed. */
  staleLockThresholdMs: z
    .number()
    .int()
    .min(5000)
    .default(60000)
    .describe(
      'Age in ms after which an index.lock is considered stale and force-removed. Default: 60000.',
    ),
  /** Circuit breaker: trip after this many consecutive commit failures. */
  maxConsecutiveFailures: z
    .number()
    .int()
    .min(1)
    .default(5)
    .describe(
      'Circuit breaker: trip after this many consecutive commit failures. Default: 5.',
    ),
  /**
   * Circuit breaker cooldown in ms. Once tripped, pending files are
   * retained (re-queued, never discarded) and a single half-open recovery
   * attempt is allowed once this cooldown elapses — without requiring a
   * new file-change event.
   */
  circuitBreakerCooldownMs: z
    .number()
    .int()
    .min(1000)
    .default(300000)
    .describe(
      'Circuit breaker cooldown in ms before a half-open recovery attempt. Default: 300000 (5 minutes).',
    ),
  /** Git branch name for VCS operations. Squash and the startup branch check use this instead of dynamic detection. */
  branch: z
    .string()
    .min(1)
    .default('master')
    .describe('Git branch name for VCS operations. Default: "master".'),
  /**
   * Size cap for versioned files (D80). A new file over it is not staged;
   * a tracked file that grows past it is untracked in its own commit.
   * `0` disables the cap. Read at each staging (no restart needed).
   */
  maxFileBytes: byteSizeSchema
    .optional()
    .describe(
      "Size cap for versioned files: bytes, or a string with a k, m or g suffix (binary units). A new file over it is not staged; a tracked file that grows past it is untracked (its history ends at its last committed version). 0 disables the cap. Default: 100000000 (100 MB, under GitHub's 100 MiB file limit).",
    ),
});

/** Root-level VCS configuration. */
export type VcsConfig = z.infer<typeof vcsConfigSchema>;

/**
 * Per-root VCS overrides extending the root-level VCS config.
 */
export const watchPathVcsConfigSchema = vcsConfigSchema.extend({
  /** Git remote URL for this watch root. */
  remote: z.string().optional().describe('Git remote URL for this watch root.'),
  /** Access token override for this watch root. Supports env var substitution. */
  accessToken: z
    .string()
    .optional()
    .describe(
      'Access token override for this watch root. Supports env var substitution (e.g., "${GIT_TOKEN}").',
    ),
});

/** Per-root VCS overrides. */
export type WatchPathVcsConfig = z.infer<typeof watchPathVcsConfigSchema>;

/**
 * Watch path entry: a glob string, or an object with a path and its VCS and gitignore overrides.
 */
export const watchPathEntrySchema = z.union([
  z.string().describe('Glob pattern for files to watch.'),
  z.object({
    /** Glob pattern for files to watch. */
    path: z.string().describe('Glob pattern for files to watch.'),
    /** Per-root VCS overrides. */
    vcs: watchPathVcsConfigSchema
      .partial()
      .optional()
      .describe('Per-root VCS configuration overrides.'),
    /** Per-path override of `watch.respectGitignore`. */
    respectGitignore: z
      .boolean()
      .optional()
      .describe(
        'Override of watch.respectGitignore for the files this path matches: false indexes them even when a .gitignore excludes them. watch.ignored still applies. A file several paths match is skipped as gitignored only if every one of them respects .gitignore. Default: watch.respectGitignore.',
      ),
  }),
]);

/** A single watch path entry: string or object with per-path overrides. */
export type WatchPathEntry = z.infer<typeof watchPathEntrySchema>;

/**
 * Normalized watch path with resolved VCS config.
 */
export interface NormalizedWatchPath {
  /** Glob pattern for files to watch. */
  path: string;
  /** Per-root VCS overrides. */
  vcs?: Partial<WatchPathVcsConfig>;
  /** Override of `watch.respectGitignore` for the files this path matches. */
  respectGitignore?: boolean;
}

/**
 * Normalize a mixed array of string and object watch paths into a uniform shape.
 *
 * @param paths - Array of string or object watch path entries.
 * @returns Array of normalized watch paths.
 */
export function normalizeWatchPaths(
  paths: WatchPathEntry[],
): NormalizedWatchPath[] {
  return paths.map((entry) => {
    if (typeof entry === 'string') {
      return { path: entry };
    }
    return {
      path: entry.path,
      vcs: entry.vcs,
      respectGitignore: entry.respectGitignore,
    };
  });
}

/**
 * Extract plain path strings from a mixed watch paths array.
 * Useful for downstream consumers that only need glob strings.
 *
 * @param paths - Array of string or object watch path entries.
 * @returns Array of path strings.
 */
export function extractWatchPathStrings(paths: WatchPathEntry[]): string[] {
  return paths.map((entry) => (typeof entry === 'string' ? entry : entry.path));
}
