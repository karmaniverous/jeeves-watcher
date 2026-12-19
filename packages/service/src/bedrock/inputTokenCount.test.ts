/**
 * @module bedrock/inputTokenCount.test
 * The Bedrock input-token count: read from the response header when it is a whole number, ignored otherwise, and reported through a command's own deserialize middleware.
 */

import {
  InvokeModelCommand,
  type InvokeModelCommandOutput,
} from '@aws-sdk/client-bedrock-runtime';
import { describe, expect, it, vi } from 'vitest';

import {
  INPUT_TOKEN_COUNT_HEADER,
  inputTokenCount,
  watchInputTokens,
} from './inputTokenCount';

describe('inputTokenCount', () => {
  it.each([
    [{ headers: { [INPUT_TOKEN_COUNT_HEADER]: '1532' } }, 1532],
    [{ headers: { [INPUT_TOKEN_COUNT_HEADER]: '0' } }, 0],
    [{ headers: { [INPUT_TOKEN_COUNT_HEADER]: '12.5' } }, undefined],
    [{ headers: { [INPUT_TOKEN_COUNT_HEADER]: '' } }, undefined],
    [{ headers: { [INPUT_TOKEN_COUNT_HEADER]: 7 } }, undefined],
    [{ headers: {} }, undefined],
    [{ headers: null }, undefined],
    [{}, undefined],
    [null, undefined],
    ['text', undefined],
  ])('reads %j as %s', (response, tokens) => {
    expect(inputTokenCount(response)).toBe(tokens);
  });
});

/** A stand-in output: the middleware passes it through untouched. */
const OUTPUT = {} as InvokeModelCommandOutput;

describe('watchInputTokens', () => {
  /** Run the command's own middleware over a response with `headers`. */
  async function respond(headers: Record<string, string>) {
    const command = new InvokeModelCommand({ modelId: 'm', body: '{}' });
    const onTokens = vi.fn();
    watchInputTokens(command, onTokens);
    const handler = command.middlewareStack.resolve(
      () =>
        Promise.resolve({
          response: { statusCode: 200, headers },
          output: OUTPUT,
        }),
      {},
    );
    const result = await handler({ input: command.input });
    return { onTokens, result };
  }

  it('reports the count of the response', async () => {
    const { onTokens, result } = await respond({
      [INPUT_TOKEN_COUNT_HEADER]: '99',
    });
    expect(onTokens).toHaveBeenCalledExactlyOnceWith(99);
    expect(result.output).toBe(OUTPUT);
  });

  it('reports nothing without the header', async () => {
    const { onTokens } = await respond({});
    expect(onTokens).not.toHaveBeenCalled();
  });
});
