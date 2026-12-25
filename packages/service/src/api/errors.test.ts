/**
 * @module api/errors.test
 * The service's error helpers: arguments are capped (`capArg`); `Retry-After` helpers; one pipeline class per issue type and render failures by issue type (`pipelineErrors`).
 */

import { ISSUE_TYPES } from '@karmaniverous/jeeves-watcher-core';
import { describe, expect, it } from 'vitest';

import {
  capArg,
  documentBusy,
  embeddingUnavailable,
  MESSAGE_ARG_MAX,
  vcsBusy,
} from './errors';
import {
  isPipelineIssueType,
  PIPELINE_ERRORS,
  pipelineErrorCode,
  renderFailureError,
} from './pipelineErrors';

describe('capArg', () => {
  it('leaves an argument up to the limit alone', () => {
    const value = 'x'.repeat(MESSAGE_ARG_MAX);
    expect(capArg(value)).toBe(value);
  });

  it('cuts a longer argument to the limit, marking the cut', () => {
    const capped = capArg('x'.repeat(MESSAGE_ARG_MAX + 1));
    expect(capped).toHaveLength(MESSAGE_ARG_MAX);
    expect(capped).toBe(`${'x'.repeat(MESSAGE_ARG_MAX - 1)}…`);
  });
});

describe('Retry-After helpers', () => {
  it('documentBusy carries Retry-After: 10', () => {
    expect(documentBusy()).toMatchObject({
      code: 'WATCHER_NOT_AVAILABLE',
      statusCode: 503,
      headers: { 'retry-after': '10' },
    });
  });

  it('vcsBusy carries Retry-After: 30', () => {
    expect(vcsBusy()).toMatchObject({
      code: 'WATCHER_NOT_AVAILABLE',
      statusCode: 503,
      headers: { 'retry-after': '30' },
    });
  });

  it.each([
    [0, '1'],
    [1, '1'],
    [1000, '1'],
    [1001, '2'],
    [2500, '3'],
  ])('embeddingUnavailable rounds %ims up to Retry-After %s', (ms, header) => {
    expect(embeddingUnavailable(ms)).toMatchObject({
      code: 'WATCHER_EMBEDDING_UNAVAILABLE',
      statusCode: 503,
      headers: { 'retry-after': header },
    });
  });

  it('embeddingUnavailable without a known delay sends no Retry-After', () => {
    expect(embeddingUnavailable()).not.toHaveProperty('headers');
  });
});

describe('pipeline codes (D203 (2))', () => {
  it.each([
    ['extraction_error', 'WATCHER_PIPELINE_EXTRACTION_ERROR'],
    ['interpolation_error', 'WATCHER_PIPELINE_INTERPOLATION_ERROR'],
    ['match_failed', 'WATCHER_PIPELINE_MATCH_FAILED_ERROR'],
    ['type_collision', 'WATCHER_PIPELINE_TYPE_COLLISION_ERROR'],
    ['too_large', 'WATCHER_PIPELINE_TOO_LARGE_ERROR'],
  ] as const)('%s -> %s', (issue, code) => {
    expect(pipelineErrorCode(issue)).toBe(code);
  });

  it('has one class per issue type except the two with their own code', () => {
    expect(Object.keys(PIPELINE_ERRORS)).toEqual(
      ISSUE_TYPES.filter(
        (t) => t !== 'source_unavailable' && t !== 'unsupported_content_type',
      ),
    );
    expect(isPipelineIssueType('source_unavailable')).toBe(false);
    expect(isPipelineIssueType('unsupported_content_type')).toBe(false);
    expect(isPipelineIssueType('no_content')).toBe(true);
  });
});

describe('renderFailureError', () => {
  it.each([
    ['source_unavailable', 'WATCHER_SOURCE_UNAVAILABLE', 502],
    ['unsupported_content_type', 'WATCHER_UNSUPPORTED_CONTENT_TYPE', 422],
    ['rule_missing', 'WATCHER_PIPELINE_RULE_MISSING_ERROR', 422],
    [undefined, 'WATCHER_PIPELINE_EXTRACTION_ERROR', 422],
  ] as const)('%s -> %s (%i)', (issue, code, statusCode) => {
    expect(renderFailureError(issue)).toMatchObject({ code, statusCode });
  });
});
