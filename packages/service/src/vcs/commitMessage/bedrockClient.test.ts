/**
 * @module vcs/commitMessage/bedrockClient.test
 * The Bedrock Converse call: model id, system prompt, one user message, maxTokens, requestFields as additionalModelRequestFields; the first non-empty text block (reasoning blocks skipped); an SDK error as a CommitMessageCallError with its status. Fake client, no network.
 */

import type {
  BedrockRuntimeClient,
  ConverseCommand,
} from '@aws-sdk/client-bedrock-runtime';
import { describe, expect, it, vi } from 'vitest';

import { createBedrockConverseClient } from './bedrockClient';
import { CommitMessageCallError } from './client';

/** A client whose `send` is a mock. */
function fakeClient(send: (command: ConverseCommand) => Promise<unknown>) {
  const mock = vi.fn(send);
  return {
    client: { send: mock } as unknown as BedrockRuntimeClient,
    send: mock,
  };
}

/** A Converse reply holding these content blocks. */
function reply(content: unknown[]) {
  return { output: { message: { role: 'assistant', content } } };
}

describe('createBedrockConverseClient', () => {
  it('sends the Converse request and returns the first text block', async () => {
    const { client, send } = fakeClient(() =>
      Promise.resolve(
        reply([
          { reasoningContent: { reasoningText: { text: 'hmm' } } },
          { text: '' },
          { text: 'Add logging' },
        ]),
      ),
    );
    const converse = createBedrockConverseClient({
      client,
      modelId: 'us.anthropic.claude-haiku-5-5',
      maxTokens: 1024,
    });

    expect(await converse.complete('sys', 'user text')).toBe('Add logging');
    expect(send.mock.calls[0][0].input).toEqual({
      modelId: 'us.anthropic.claude-haiku-5-5',
      system: [{ text: 'sys' }],
      messages: [{ role: 'user', content: [{ text: 'user text' }] }],
      inferenceConfig: { maxTokens: 1024 },
    });
  });

  it('sends requestFields as additionalModelRequestFields', async () => {
    const { client, send } = fakeClient(() => Promise.resolve(reply([])));
    const converse = createBedrockConverseClient({
      client,
      modelId: 'm.x',
      maxTokens: 8,
      requestFields: { reasoning: { effort: 'low' } },
    });

    expect(await converse.complete('s', 'u')).toBeUndefined();
    expect(send.mock.calls[0][0].input.additionalModelRequestFields).toEqual({
      reasoning: { effort: 'low' },
    });
  });

  it('returns undefined for a reply with no message', async () => {
    const { client } = fakeClient(() => Promise.resolve({}));
    const converse = createBedrockConverseClient({
      client,
      modelId: 'm.x',
      maxTokens: 8,
    });
    expect(await converse.complete('s', 'u')).toBeUndefined();
  });

  it('throws a CommitMessageCallError with the SDK status and name', async () => {
    const sdk = Object.assign(new Error('no such model'), {
      name: 'ResourceNotFoundException',
      $metadata: { httpStatusCode: 404 },
    });
    const { client } = fakeClient(() => Promise.reject(sdk));
    const converse = createBedrockConverseClient({
      client,
      modelId: 'm.x',
      maxTokens: 8,
    });

    const error = await converse.complete('s', 'u').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CommitMessageCallError);
    expect(error).toMatchObject({
      status: 404,
      message: 'ResourceNotFoundException: no such model',
      cause: sdk,
    });
  });
});
