/**
 * @module api/vcs
 * Zod request schemas for the version-history endpoints in the endpoint catalog (`GET /vcs/show`). No I/O.
 */

import { z } from 'zod';

/**
 * A required, non-empty string whose missing or empty value is reported as
 * `error` (a schema-level `error` also words the schema's own checks, here
 * `min(1)`).
 *
 * @param error - Message for a missing, non-string or empty value.
 * @param description - Field description (OpenAPI and tool text).
 * @returns The field schema.
 */
function requiredString(error: string, description: string) {
  return z.string({ error }).min(1).describe(description);
}

/**
 * A required, non-empty query parameter, reported as
 * `Missing required query parameter: <name>`.
 *
 * @param name - Parameter name.
 * @param description - Parameter description (OpenAPI and tool text).
 * @returns The parameter schema.
 */
function requiredQueryParam(name: string, description: string) {
  return requiredString(
    `Missing required query parameter: ${name}`,
    description,
  );
}

/** Query string of `GET /vcs/show`. */
export const vcsShowQuerySchema = z.object({
  /** Absolute path of the file inside a VCS-enabled watch root. */
  path: requiredQueryParam('path', 'File path to retrieve.'),
  /** Version identifier (a commit). */
  commit: requiredQueryParam('commit', 'Version identifier.'),
});

/** Query string of `GET /vcs/show`. */
export type VcsShowQuery = z.infer<typeof vcsShowQuerySchema>;

/** Response body of `GET /vcs/status`. */
export const vcsStatusResponseSchema = z.object({
  /** Whether any watch root is under version control. */
  enabled: z.boolean(),
  /** One entry per version-controlled watch root. */
  roots: z.array(
    z.object({
      /** Absolute path of the root, the working tree of its repository. */
      path: z.string(),
      /**
       * Commits on the current branch, not files; 0 before the first commit.
       */
      tracked: z.number().int().nonnegative(),
      /** The newest commit, or null before the first. */
      lastCommit: z
        .object({
          /** Full commit hash. */
          hash: z.string(),
          /** Subject line. */
          message: z.string(),
          /** Author date, ISO 8601. */
          timestamp: z.string(),
        })
        .nullable(),
      /**
       * The configured remote, where commits are pushed; else the repository's
       * `origin`, which is never pushed to; null with neither.
       */
      remoteUrl: z.string().nullable(),
      /**
       * ISO 8601 time of the last successful push of commits since the service
       * started, or null. The force push after a squash does not count.
       */
      lastPush: z.string().nullable(),
      /**
       * Failed pushes of commits since the service started, oldest first; a
       * later success does not clear them. A failed force push after a squash
       * is only logged.
       */
      pushErrors: z.array(
        z.object({
          /** ISO 8601 time of the failed push. */
          timestamp: z.string(),
          /** Why the push failed (credentials redacted). */
          message: z.string(),
        }),
      ),
      /** The root's commit circuit breaker (null without a manager). */
      breaker: z
        .object({
          /** Consecutive commit failures since the last success. */
          consecutiveFailures: z.number().int().nonnegative(),
          /** Whether the breaker is tripped. */
          tripped: z.boolean(),
          /** ISO 8601 time of the current trip, or null. */
          trippedAt: z.string().nullable(),
          /** Message of the most recent failure, or null. */
          lastError: z.string().nullable(),
          /** Files queued or in flight, not yet committed. */
          pendingCount: z.number().int().nonnegative(),
        })
        .nullable(),
    }),
  ),
});

/** Response body of `GET /vcs/status`. */
export type VcsStatusResponse = z.infer<typeof vcsStatusResponseSchema>;

/** Query string of `GET /vcs/history`. */
export const vcsHistoryQuerySchema = z.object({
  /**
   * Absolute path or glob; it may span several roots, whose commits are merged.
   */
  glob: requiredQueryParam('glob', 'Glob inside a VCS-enabled watch root.'),
  /** A date in any form `git log` accepts (`2026-01-31`, `2 weeks ago`). */
  since: z
    .string()
    .optional()
    .describe('Only commits after this date (any date git log accepts).'),
  /** A date in any form `git log` accepts. */
  until: z
    .string()
    .optional()
    .describe('Only commits before this date (any date git log accepts).'),
  /**
   * A number as text, being a query parameter; applied after the roots are
   * merged.
   */
  limit: z.string().optional().describe('Most commits to return (default 20).'),
});

/** Query string of `GET /vcs/history`. */
export type VcsHistoryQuery = z.infer<typeof vcsHistoryQuerySchema>;

/** Response body of `GET /vcs/history`: commits touching the glob, newest first. */
export const vcsHistoryResponseSchema = z.array(
  z.object({
    /** Full commit hash. */
    commit: z.string(),
    /** Subject line. */
    message: z.string(),
    /** Author date, ISO 8601, which the list is ordered by. */
    timestamp: z.string(),
    /** Files of the commit that match the glob, relative to their root. */
    files: z.array(z.string()),
  }),
);

/** Response body of `GET /vcs/history`. */
export type VcsHistoryResponse = z.infer<typeof vcsHistoryResponseSchema>;

/** Query string of `GET /vcs/diff`. */
export const vcsDiffQuerySchema = z.object({
  /** Absolute path or glob; the diffs of several roots are joined. */
  glob: requiredQueryParam('glob', 'Glob inside a VCS-enabled watch root.'),
  /** The older version: any revision Git understands. */
  commit: requiredQueryParam('commit', 'Version to diff from.'),
  /**
   * The newer version; without it, the last commit (`HEAD`), so uncommitted
   * changes never show.
   */
  commitEnd: z
    .string()
    .optional()
    .describe('Version to diff to (default: the last commit).'),
});

/** Query string of `GET /vcs/diff`. */
export type VcsDiffQuery = z.infer<typeof vcsDiffQuerySchema>;

/** Response body of `GET /vcs/diff`: a unified diff, `text/plain`. */
export const vcsDiffResponseSchema = z.string();

/** Query string of `GET /vcs/check-exclusion`. */
export const vcsCheckExclusionQuerySchema = z.object({
  /** Absolute path; the file need not exist. */
  path: requiredQueryParam('path', 'Path inside a VCS-enabled watch root.'),
});

/** Query string of `GET /vcs/check-exclusion`. */
export type VcsCheckExclusionQuery = z.infer<
  typeof vcsCheckExclusionQuerySchema
>;

/**
 * Response body of `GET /vcs/check-exclusion` (D82): whether git ignores the
 * path and, when it does, the matching pattern, the file holding it
 * (`.git/info/exclude` for a VCS-only exclusion) and its line number.
 */
export const vcsCheckExclusionResponseSchema = z.object({
  /** Whether git ignores the path (a tracked path never is). */
  excluded: z.boolean(),
  /** The matching pattern. */
  rule: z.string().optional(),
  /** The file holding the pattern, as git names it. */
  source: z.string().optional(),
  /** The pattern's 1-based line number in `source`. */
  line: z.number().int().positive().optional(),
});

/** Response body of `GET /vcs/check-exclusion`. */
export type VcsCheckExclusionResponse = z.infer<
  typeof vcsCheckExclusionResponseSchema
>;

/** Request body of `POST /vcs/revert`. */
export const vcsRevertRequestSchema = z.object({
  /**
   * Absolute path of a file or folder, looked up in `commit`, not the working
   * tree. Wildcards are not expanded there: a pattern restores nothing, unless
   * a whole root lies under it.
   */
  glob: requiredString(
    'Missing required body parameters: glob, commit',
    'Path of the file or folder to restore; wildcards are not expanded.',
  ),
  /** Any revision Git understands. A root that does not have it is skipped. */
  commit: requiredString(
    'Missing required body parameters: glob, commit',
    'Version to restore from.',
  ),
  /** Leave files deleted since `commit` deleted; by default they come back. */
  existingOnly: z
    .boolean()
    .optional()
    .describe('Restore only files that exist in the working tree.'),
});

/** Request body of `POST /vcs/revert`. */
export type VcsRevertRequest = z.infer<typeof vcsRevertRequestSchema>;

/** Response body of `POST /vcs/revert`. */
export const vcsRevertResponseSchema = z.object({
  /** Number of `files`; 0 when nothing matched. */
  restored: z.number().int().nonnegative(),
  /**
   * Absolute paths of the files written, whether or not their content changed.
   */
  files: z.array(z.string()),
});

/** Response body of `POST /vcs/revert`. */
export type VcsRevertResponse = z.infer<typeof vcsRevertResponseSchema>;

/** Most files `POST /vcs/exclude` untracks without `userConfirmed: true` (D103, #320). */
export const VCS_EXCLUDE_CONFIRM_THRESHOLD = 100;

/** Request body of `POST /vcs/exclude` (Design 5, D81, D103). */
export const vcsExcludeRequestSchema = z.object({
  /**
   * One gitignore pattern: brackets are a character class, unlike in a path.
   */
  glob: requiredString(
    'Missing required body parameter: glob',
    "One gitignore pattern, absolute (under a VCS root) or relative to `root`. It is written root-anchored (`/` + the root-relative pattern) to the root's `.git/info/exclude`. Brackets are a character class: escape them to name a file literally (`Report \\[draft\\].docx`). A newline, a leading `!` or `#`, braces, or a pattern matching the whole root is refused.",
  ),
  /**
   * Take the pattern away again. The untracked files are versioned from their
   * next change.
   */
  remove: z
    .boolean()
    .optional()
    .describe(
      'Remove the pattern instead of adding it (from `.git/info/exclude`, else from the `.gitignore` a 0.20.0 exclude wrote). Files are not re-added; their next change is versioned again.',
    ),
  /** Needed only for a pattern relative to a root. */
  root: z
    .string()
    .optional()
    .describe(
      'VCS root to write under (default: the root containing the glob); a glob outside it is refused.',
    ),
  /**
   * The user's consent to end the history of more than {@link
   * VCS_EXCLUDE_CONFIRM_THRESHOLD} files; never set it for them.
   */
  userConfirmed: z
    .boolean()
    .optional()
    .describe(
      `Set true only after the user agreed: required when adding the pattern would untrack more than ${String(VCS_EXCLUDE_CONFIRM_THRESHOLD)} files (else 428 \`WATCHER_CONFIRMATION_REQUIRED\`, nothing written).`,
    ),
  /** Only count the files; wins over `userConfirmed`. */
  dryRun: z
    .boolean()
    .optional()
    .describe(
      'Write nothing and answer how many files adding the pattern would untrack (0 with `remove`). Wins over `userConfirmed`.',
    ),
});

/** Request body of `POST /vcs/exclude`. */
export type VcsExcludeRequest = z.infer<typeof vcsExcludeRequestSchema>;

/** `POST /vcs/exclude` reply when the exclusion was written. */
const vcsExcludeDoneResponseSchema = z.object({
  /** Only a success has this body; failures are error responses. */
  ok: z.literal(true),
  /** The file written: the root's `.git/info/exclude`, or the `.gitignore` a removed 0.20.0 pattern was in. */
  file: z.string(),
  /**
   * What happened to the pattern: `removed` answers a request with `remove`.
   */
  action: z.enum(['added', 'removed']),
  /** Paths removed from the index (in HEAD or staged); 0 for `removed`. */
  untracked: z.number().int().nonnegative(),
});

/**
 * `POST /vcs/exclude` reply to `dryRun: true`: nothing was written (#320).
 */
const vcsExcludeDryRunResponseSchema = z.object({
  /** Marks the preview, and tells it from the reply to a written exclusion. */
  dryRun: z.literal(true),
  /** Files adding the pattern would untrack; 0 for `remove`. */
  untracked: z.number().int().nonnegative(),
});

/**
 * Response body of `POST /vcs/exclude`: the written exclusion, or the
 * `dryRun` preview (tell them apart by `dryRun`). Over the threshold without
 * `userConfirmed: true` the route answers 428
 * `WATCHER_CONFIRMATION_REQUIRED` instead, nothing written (#320).
 */
export const vcsExcludeResponseSchema = z.union([
  vcsExcludeDoneResponseSchema,
  vcsExcludeDryRunResponseSchema,
]);

/** Response body of `POST /vcs/exclude`. */
export type VcsExcludeResponse = z.infer<typeof vcsExcludeResponseSchema>;
