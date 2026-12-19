/**
 * @module vcs/commitMessage/anthropicClient
 * The Anthropic Messages API call behind commit messages: `max_tokens` from config, `requestFields` merged into the body under the keys the watcher sets. Network I/O (fetch).
 */

import { CommitMessageCallError, type CommitMessageClient } from './client';

/** The Messages API endpoint. */
const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';

/** Request timeout in milliseconds. */
export const COMMIT_MESSAGE_TIMEOUT_MS = 15_000;

/** What the Anthropic call is built from. */
export interface AnthropicClientOptions {
  /** The model. */
  model: string;
  /** `max_tokens`. */
  maxTokens: number;
  /** Extra body fields (the schema refuses the ones set here). */
  requestFields?: Record<string, unknown>;
  /** The API key. */
  apiKey: string;
}

/**
 * An Anthropic Messages API client for commit messages.
 *
 * @param options - Model, budget, extra fields, key.
 * @returns The client.
 */
export function createAnthropicClient(
  options: AnthropicClientOptions,
): CommitMessageClient {
  return {
    complete: async (system, user) => {
      const response = await fetch(ANTHROPIC_MESSAGES_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': options.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          ...options.requestFields,
          model: options.model,
          max_tokens: options.maxTokens,
          system,
          messages: [{ role: 'user', content: user }],
        }),
        signal: AbortSignal.timeout(COMMIT_MESSAGE_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new CommitMessageCallError(
          response.status,
          await response.text(),
        );
      }
      const data = (await response.json()) as {
        content?: Array<{ type: string; text?: string }>;
      };
      return data.content?.find((b) => b.type === 'text')?.text;
    },
  };
}
