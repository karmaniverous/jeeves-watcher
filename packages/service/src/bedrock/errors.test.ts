/**
 * @module bedrock/errors.test
 * Bedrock error classification (Design 1): rate limits, transient faults and network errors, permanent client errors, and the error carrying `status`.
 */

import { describe, expect, it } from 'vitest';

import { BedrockCallError, classifyBedrockError } from './errors';

/** An AWS SDK-shaped error. */
function sdkError(
  name: string,
  status?: number,
  fault?: 'client' | 'server',
): Error {
  return Object.assign(new Error(`${name} happened`), {
    name,
    ...(fault ? { $fault: fault } : {}),
    $metadata: status === undefined ? {} : { httpStatusCode: status },
  });
}

describe('classifyBedrockError', () => {
  it.each([
    ['ThrottlingException', 429],
    ['ServiceQuotaExceededException', 400],
  ])('%s is rate-limited', (name, status) => {
    expect(classifyBedrockError(sdkError(name, status))).toEqual({
      kind: 'rate_limited',
      status,
      message: `${name}: ${name} happened`,
    });
  });

  it('an unnamed 429 is rate-limited', () => {
    expect(classifyBedrockError(sdkError('Other', 429)).kind).toBe(
      'rate_limited',
    );
  });

  it.each([
    ['ServiceUnavailableException', 503],
    ['InternalServerException', 500],
    ['ModelNotReadyException', 429],
    ['ModelTimeoutException', 408],
    ['TimeoutError', undefined],
  ])('%s is transient', (name, status) => {
    expect(classifyBedrockError(sdkError(name, status)).kind).toBe('transient');
  });

  it('a server fault or a 5xx is transient', () => {
    expect(classifyBedrockError(sdkError('X', 400, 'server')).kind).toBe(
      'transient',
    );
    expect(classifyBedrockError(sdkError('X', 502)).kind).toBe('transient');
  });

  it('a network error (no response) is transient', () => {
    const error = Object.assign(new Error('socket hang up'), {
      code: 'ECONNRESET',
    });
    expect(classifyBedrockError(error)).toEqual({
      kind: 'transient',
      message: 'Error: socket hang up',
    });
  });

  it('an expired signature is transient; another signature fault is not', () => {
    const fault = (message: string) =>
      Object.assign(new Error(message), {
        name: 'InvalidSignatureException',
        $fault: 'client',
        $metadata: { httpStatusCode: 403 },
      });
    expect(
      classifyBedrockError(
        fault(
          'Signature expired: 20261219T030000Z is now earlier than 20261219T030500Z',
        ),
      ),
    ).toMatchObject({ kind: 'transient', status: 403 });
    expect(
      classifyBedrockError(
        fault('The request signature we calculated does not match'),
      ).kind,
    ).toBe('permanent');
  });

  it.each([
    ['AccessDeniedException', 403],
    ['ValidationException', 400],
    ['ResourceNotFoundException', 404],
    ['ModelErrorException', 424],
  ])('%s is permanent and keeps its status', (name, status) => {
    expect(classifyBedrockError(sdkError(name, status, 'client'))).toEqual({
      kind: 'permanent',
      status,
      message: `${name}: ${name} happened`,
    });
  });

  it('missing credentials are permanent', () => {
    expect(
      classifyBedrockError(sdkError('CredentialsProviderError')).kind,
    ).toBe('permanent');
  });

  it('reads a value that is not an error', () => {
    expect(classifyBedrockError('boom')).toEqual({
      kind: 'transient',
      message: 'Error: boom',
    });
  });
});

describe('BedrockCallError', () => {
  it('carries status and kind', () => {
    const cause = sdkError('AccessDeniedException', 403);
    const error = new BedrockCallError(classifyBedrockError(cause), cause);
    expect(error.status).toBe(403);
    expect(error.kind).toBe('permanent');
    expect(error.message).toBe(
      'Bedrock AccessDeniedException: AccessDeniedException happened',
    );
    expect(error.cause).toBe(cause);
    expect(error.name).toBe('BedrockCallError');
  });
});
