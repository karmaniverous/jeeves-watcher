/**
 * @module api/pipelineErrors
 * The render-failure errors (0.22.0, D203 (2)): one `defineError` class per pipeline issue type, coded `WATCHER_PIPELINE_<TYPE>_ERROR` (422), and `renderFailureError`, which picks the caller's error for an issue type. Pure.
 */

import { defineError } from '@karmaniverous/jeeves/fastify';
import {
  ISSUE_TYPES,
  type IssueType,
} from '@karmaniverous/jeeves-watcher-core';

import { SourceUnavailable, UnsupportedContentType } from './errors';

/** The issue types with their own code rather than a pipeline code. */
const NON_PIPELINE_ISSUE_TYPES = [
  'source_unavailable',
  'unsupported_content_type',
] as const;

/** An issue type with a `WATCHER_PIPELINE_<TYPE>_ERROR` code (D203 (2)). */
export type PipelineIssueType = Exclude<
  IssueType,
  (typeof NON_PIPELINE_ISSUE_TYPES)[number]
>;

/** Each pipeline issue type's caller-facing message. */
const PIPELINE_MESSAGES: Readonly<Record<PipelineIssueType, string>> = {
  type_collision: "The document's metadata types conflict with each other.",
  interpolation_error:
    "A rule's template or set expression failed for this document.",
  extraction_error: 'The document could not be extracted.',
  embedding_error: 'The document could not be embedded.',
  upsert_error: 'The document could not be written to the vector store.',
  match_failed: 'The document does not match its designated rule.',
  rule_missing: 'The designated rule does not exist.',
  no_content: 'The document has no content to render.',
  too_large: 'The document is over a processing size limit.',
};

/**
 * The `WATCHER_PIPELINE_<TYPE>_ERROR` code of an issue type: the type in
 * upper case with a trailing `_error` dropped, so the suffix never doubles
 * (`extraction_error` gives `WATCHER_PIPELINE_EXTRACTION_ERROR`). Pure.
 *
 * @param issueType - A pipeline issue type.
 * @returns Its code.
 */
export function pipelineErrorCode(issueType: PipelineIssueType): string {
  return `WATCHER_PIPELINE_${issueType.replace(/_error$/, '').toUpperCase()}_ERROR`;
}

/** Whether an issue type has a pipeline code. */
export function isPipelineIssueType(
  issueType: IssueType,
): issueType is PipelineIssueType {
  return !(NON_PIPELINE_ISSUE_TYPES as readonly string[]).includes(issueType);
}

/** One `defineError` class per pipeline issue type, built from `ISSUE_TYPES`. */
export const PIPELINE_ERRORS = Object.fromEntries(
  ISSUE_TYPES.filter(isPipelineIssueType).map((type) => [
    type,
    defineError(pipelineErrorCode(type), PIPELINE_MESSAGES[type], 422),
  ]),
) as Readonly<Record<PipelineIssueType, ReturnType<typeof defineError>>>;

/**
 * The caller's error for a render failure, by issue type:
 * `source_unavailable` is `SourceUnavailable` (502),
 * `unsupported_content_type` is `UnsupportedContentType` (422), every other
 * type its pipeline class (422); a failure without a known issue type is an
 * extraction error (D203 (2)). Pure.
 *
 * @param issueType - The failure's issue type, if known.
 * @returns The error to throw.
 */
export function renderFailureError(issueType: IssueType | undefined): Error {
  if (issueType === 'source_unavailable') return new SourceUnavailable();
  if (issueType === 'unsupported_content_type')
    return new UnsupportedContentType();
  return new PIPELINE_ERRORS[issueType ?? 'extraction_error']();
}
