/**
 * @module vcs/commitMessage/anthropicClient.test
 * The Anthropic Messages call: URL, headers, body (`max_tokens` from config, `requestFields` merged under the keys the watcher sets), the first text block, and a non-OK response as a CommitMessageCallError. Mocks fetch.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createAnthropicClient } from './anthropicClient';
import { CommitMessageCallError } from './client';

/** A JSON Response. */
function mockResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status });
}

/** The parsed body of the n-th fetch call. */
function sentBody(call = 0): Record<string, unknown> {
  return JSON.parse(
    vi.mocked(fetch).mock.calls[call][1]?.body as string,
  ) as Record<string, unknown>;
}

describe('createAnthropicClient', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('posts the Messages request and returns the first text block', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      mockResponse(200, {
        content: [
          { type: 'thinking', thinking: '...' },
          { type: 'text', text: 'Add logging' },
        ],
      }),
    );
    const client = createAnthropicClient({
      model: 'claude-haiku-5-5',
      maxTokens: 1024,
      apiKey: 'test-api-key',
    });

    expect(await client.complete('sys', 'user text')).toBe('Add logging');
    const [url, options] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    const headers = options?.headers as Record<string, string>;
    expect(headers['x-api-key']).toBe('test-api-key');
    expect(headers['anthropic-version']).toBe('2023-06-01');
    expect(options?.signal).toBeInstanceOf(AbortSignal);
    expect(sentBody()).toEqual({
      model: 'claude-haiku-5-5',
      max_tokens: 1024,
      system: 'sys',
      messages: [{ role: 'user', content: 'user text' }],
    });
  });

  it('merges requestFields, which cannot replace the keys it sets', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(mockResponse(200, { content: [] }));
    const client = createAnthropicClient({
      model: 'claude-opus-5-5',
      maxTokens: 256,
      apiKey: 'k',
      requestFields: {
        thinking: { type: 'adaptive' },
        model: 'other',
        max_tokens: 1,
      },
    });

    expect(await client.complete('sys', 'u')).toBeUndefined();
    expect(sentBody()).toMatchObject({
      thinking: { type: 'adaptive' },
      model: 'claude-opus-5-5',
      max_tokens: 256,
    });
  });

  it('throws a CommitMessageCallError with the status and body on a non-OK reply', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response('{"error":"not_found"}', { status: 404 }),
    );
    const client = createAnthropicClient({
      model: 'gone',
      maxTokens: 1,
      apiKey: 'k',
    });

    const error = await client.complete('s', 'u').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CommitMessageCallError);
    expect(error).toMatchObject({
      status: 404,
      message: '{"error":"not_found"}',
    });
  });
});
