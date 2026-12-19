/**
 * @module bedrock/errors
 * Classifies an AWS SDK error from Bedrock as rate-limited, transient or permanent (0.24.0 Design 1), once for both providers. Pure; no I/O.
 */

/** How a failed Bedrock call is handled. */
export type BedrockErrorKind = 'rate_limited' | 'transient' | 'permanent';

/** A Bedrock failure as the watcher handles it. */
export interface BedrockFailure {
  /** Rate-limited (back off), transient (retry) or permanent (fail). */
  kind: BedrockErrorKind;
  /** HTTP status of the response, when there was one. */
  status?: number;
  /** The SDK error's name and message (no credentials). */
  message: string;
}

/** Errors that mean "too many requests": the shared limiter backs off. */
const RATE_LIMITED = new Set([
  'ThrottlingException',
  'ServiceQuotaExceededException',
]);

/** Errors worth retrying as they are. */
const TRANSIENT = new Set([
  'ServiceUnavailableException',
  'InternalServerException',
  'ModelNotReadyException',
  'ModelTimeoutException',
  'TimeoutError',
  'AbortError',
]);

/**
 * A signature that expired before AWS read the request (it waited too long
 * after signing): a retry signs again. Any other signature fault (wrong
 * keys, clock skew) stays permanent.
 */
function signatureExpired(name: string, text: string): boolean {
  return (
    name === 'InvalidSignatureException' && /signature expired/i.test(text)
  );
}

/** Errors without a response that no retry can fix. */
const PERMANENT_WITHOUT_RESPONSE = new Set(['CredentialsProviderError']);

/** The fields of an AWS SDK (Smithy) error the classification reads. */
interface SdkErrorFields {
  name?: unknown;
  message?: unknown;
  $fault?: unknown;
  $metadata?: { httpStatusCode?: unknown };
}

/**
 * Classify a Bedrock call's error: throttling and quota errors are
 * rate-limited; server faults, timeouts, network errors (no response) and
 * an expired signature are transient; every other error (access, validation, a missing model, a
 * model error, missing credentials) is permanent.
 *
 * @param error - What the SDK call threw.
 * @returns The kind, the HTTP status when known, and a message.
 */
export function classifyBedrockError(error: unknown): BedrockFailure {
  const fields: SdkErrorFields =
    typeof error === 'object' && error !== null ? error : {};
  const name = typeof fields.name === 'string' ? fields.name : 'Error';
  const text =
    typeof fields.message === 'string' ? fields.message : String(error);
  const statusValue = fields.$metadata?.httpStatusCode;
  const status = typeof statusValue === 'number' ? statusValue : undefined;
  const message = `${name}: ${text}`;
  const withStatus = status === undefined ? {} : { status };

  if (RATE_LIMITED.has(name)) {
    return { kind: 'rate_limited', ...withStatus, message };
  }
  if (TRANSIENT.has(name) || signatureExpired(name, text)) {
    return { kind: 'transient', ...withStatus, message };
  }
  if (status === 429) return { kind: 'rate_limited', status, message };
  if (fields.$fault === 'server' || (status !== undefined && status >= 500)) {
    return { kind: 'transient', ...withStatus, message };
  }
  if (status === undefined && !PERMANENT_WITHOUT_RESPONSE.has(name)) {
    // No response at all: a network error or a dropped connection.
    return { kind: 'transient', message };
  }
  return { kind: 'permanent', ...withStatus, message };
}

/**
 * A Bedrock call that failed: carries `status` so embedding health reports
 * it as `http_<status>`, and `kind` so retry logic can tell it apart.
 */
export class BedrockCallError extends Error {
  /** HTTP status of the response, when there was one. */
  readonly status: number | undefined;
  /** How the failure is handled. */
  readonly kind: BedrockErrorKind;

  /**
   * @param failure - The classified failure.
   * @param cause - The SDK error.
   */
  constructor(failure: BedrockFailure, cause?: unknown) {
    super(`Bedrock ${failure.message}`, { cause });
    this.name = 'BedrockCallError';
    this.status = failure.status;
    this.kind = failure.kind;
  }
}
