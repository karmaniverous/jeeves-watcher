/**
 * @module vcs/commitMessage/client
 * The seam between the commit-message generator and a provider (0.24.0 Design 5): one completion call, and the error a failed call throws. Pure.
 */

/** One provider's completion call. */
export interface CommitMessageClient {
  /**
   * Ask the model for a reply.
   *
   * @param system - The system prompt.
   * @param user - The one user message.
   * @returns The reply's first text, or `undefined` when it has none.
   * @throws CommitMessageCallError when the provider refuses or fails.
   */
  complete: (system: string, user: string) => Promise<string | undefined>;
}

/** A provider call that failed: an HTTP status when there was one. */
export class CommitMessageCallError extends Error {
  /** HTTP status of the response, when there was one. */
  readonly status: number | undefined;

  /**
   * @param status - HTTP status, when there was a response.
   * @param message - What failed (the provider's text; no credentials).
   * @param cause - The underlying error.
   */
  constructor(status: number | undefined, message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'CommitMessageCallError';
    this.status = status;
  }
}
