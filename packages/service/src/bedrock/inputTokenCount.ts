/**
 * @module bedrock/inputTokenCount
 * Reads a Bedrock response's input-token count (the `X-Amzn-Bedrock-Input-Token-Count` header, which the SDK does not type) through a deserialize middleware on one command. No I/O of its own.
 */

import type { InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';

/** The response header carrying a request's input tokens (lower case, as Node delivers it). */
export const INPUT_TOKEN_COUNT_HEADER = 'x-amzn-bedrock-input-token-count';

/**
 * The input-token count of a raw response, when it carries a valid one.
 *
 * @param response - The raw HTTP response of the deserialize step.
 * @returns The count, or undefined.
 */
export function inputTokenCount(response: unknown): number | undefined {
  if (typeof response !== 'object' || response === null) return undefined;
  const { headers } = response as { headers?: unknown };
  if (typeof headers !== 'object' || headers === null) return undefined;
  const value = (headers as Record<string, unknown>)[INPUT_TOKEN_COUNT_HEADER];
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return undefined;
  return Number(value);
}

/**
 * Report the input-token count of `command`'s response, once it arrives.
 *
 * @param command - The command to watch.
 * @param onTokens - Called with the count when the response carries one.
 */
export function watchInputTokens(
  command: InvokeModelCommand,
  onTokens: (tokens: number) => void,
): void {
  command.middlewareStack.add(
    (next) => async (args) => {
      const result = await next(args);
      const tokens = inputTokenCount(result.response);
      if (tokens !== undefined) onTokens(tokens);
      return result;
    },
    { step: 'deserialize', name: 'jeevesInputTokenCount' },
  );
}
