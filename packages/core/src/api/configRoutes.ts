/**
 * @module api/configRoutes
 * Request and response schemas for the config inspection routes: `GET /config/schema`, `POST /config/match` and `POST /config/validate`. Envelopes are closed objects; user content (the JSON Schema document, test-path metadata, a candidate config) is an open record (spec D51). No I/O.
 */

import { z } from 'zod';

/** A config location and what is wrong (or notable) there. */
const configIssueSchema = z.object({
  /**
   * Where in the config, as dotted keys. A rule is given by index
   * (`inferenceRules.0`) or by name (`inferenceRules[notes]`).
   */
  path: z.string(),
  /** What is wrong or worth knowing there, for a person to read. */
  message: z.string(),
});

/** Response body of `GET /config/schema`: the merged config JSON Schema document. */
export const getConfigSchemaResponseSchema = z
  .record(z.string(), z.unknown())
  .describe('JSON Schema (draft 2020-12) for the watcher config.');

/** Response body of {@link getConfigSchemaResponseSchema}. */
export type GetConfigSchemaResponse = z.infer<
  typeof getConfigSchemaResponseSchema
>;

/** Request body of `POST /config/match`. */
export const matchConfigRequestSchema = z.object({
  /** Matched by name only: the files need not exist, and no content is read. */
  paths: z
    .array(z.string(), { error: 'Request body must include "paths" array' })
    .describe('File paths to test against the watch scope and rules.'),
});

/** Request body of {@link matchConfigRequestSchema}. */
export type MatchConfigRequest = z.infer<typeof matchConfigRequestSchema>;

/** Response body of `POST /config/match`: one entry per requested path, in order. */
export const matchConfigResponseSchema = z.object({
  /** One entry per path, in the order asked. */
  matches: z.array(
    z.object({
      /**
       * Names of the configured rules whose `match` accepts the path; a rule
       * that matches on content, size or date may be missing or wrongly listed.
       */
      rules: z.array(z.string()),
      /**
       * Whether `watch.paths` covers the path and `watch.ignored` does not;
       * `.gitignore` is not consulted.
       */
      watched: z.boolean(),
    }),
  ),
});

/** Response body of {@link matchConfigResponseSchema}. */
export type MatchConfigResponse = z.infer<typeof matchConfigResponseSchema>;

/** Request body of `POST /config/validate`. */
export const validateConfigRequestSchema = z.object({
  /**
   * Each top-level key replaces the running config's whole section, except
   * `inferenceRules`, which merge by name. `POST /config/apply` merges deeper.
   */
  config: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      'Partial config over the current one: each top-level key replaces the whole section, except inferenceRules, which merge by name. Omit to check the current config.',
    ),
  /**
   * Files to read and run through the rules of the candidate. Nothing is
   * indexed.
   */
  testPaths: z
    .array(z.string())
    .optional()
    .describe('Paths to run through the candidate config.'),
});

/** Request body of {@link validateConfigRequestSchema}. */
export type ValidateConfigRequest = z.infer<typeof validateConfigRequestSchema>;

/** Response body of `POST /config/validate`. */
export const validateConfigResponseSchema = z.object({
  /** Whether the config can be applied; warnings do not make it invalid. */
  valid: z.boolean(),
  /**
   * What to fix, when `valid` is false. Later checks are skipped once one
   * fails, so more can follow.
   */
  errors: z.array(configIssueSchema).optional(),
  /**
   * What is accepted but probably not meant; absent when there is none, or the
   * config is invalid.
   */
  warnings: z.array(configIssueSchema).optional(),
  /**
   * One result per test path, in order. Absent when none was given or the
   * config is invalid, and when `config` is omitted and the running config has
   * no `inferenceRules`.
   */
  testResults: z
    .array(
      z.object({
        /** The test path, as submitted. */
        path: z.string(),
        /**
         * Names of the rules that applied, in the order they applied; empty
         * with `error`.
         */
        matchedRules: z.array(z.string()),
        /** What those rules would store on the document; empty with `error`. */
        metadata: z.record(z.string(), z.unknown()),
        /**
         * Why the file was not read (not watched, not found, too large, or
         * extraction failed); absent when it was.
         */
        error: z.string().optional(),
      }),
    )
    .optional(),
});

/** Response body of {@link validateConfigResponseSchema}. */
export type ValidateConfigResponse = z.infer<
  typeof validateConfigResponseSchema
>;
