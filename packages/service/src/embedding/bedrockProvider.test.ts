/**
 * @module embedding/bedrockProvider.test
 * Bedrock embedding provider (Design 2, 3): config checks, request body and model id, batching in order, size and count checks, rate limits handed to the limiter, transient retries after beforeRetry, permanent errors not retried, and the start probe.
 */

import type { InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as BedrockClientModule from '../bedrock/client';
import { BedrockCallError } from '../bedrock/errors';
import type { EmbeddingConfig } from '../config/types';
import { createBedrockProvider } from './bedrockProvider';
import {
  EmbeddingRateLimitError,
  EmbeddingUnavailableError,
} from './rateLimitError';

const { send, region, created } = vi.hoisted(() => ({
  send: vi.fn(),
  region: vi.fn(),
  created: [] as unknown[],
}));

vi.mock('../bedrock/client', async (importOriginal) => {
  const actual = await importOriginal<typeof BedrockClientModule>();
  return {
    ...actual,
    createBedrockClient: (options: unknown) => {
      created.push(options);
      return { send, config: { region } };
    },
  };
});

const silent = pino({ level: 'silent' });

const config = {
  provider: 'bedrock',
  model: 'us.cohere.embed-v4:0',
  dimensions: 2,
} as EmbeddingConfig;

/** A response body holding `count` vectors of `size`. */
function reply(count: number, size = 2) {
  const float = Array.from({ length: count }, (_, i) =>
    Array.from({ length: size }, () => i),
  );
  return {
    body: new TextEncoder().encode(
      JSON.stringify({ embeddings: { float }, texts: [] }),
    ),
  };
}

/** An AWS SDK-shaped error. */
function sdkError(name: string, status?: number): Error {
  return Object.assign(new Error(`${name} raised`), {
    name,
    $metadata: status === undefined ? {} : { httpStatusCode: status },
  });
}

/** The parsed body of the n-th request. */
function sentBody(n: number): Record<string, unknown> {
  const command = send.mock.calls[n][0] as InvokeModelCommand;
  return JSON.parse(command.input.body as string) as Record<string, unknown>;
}

describe('createBedrockProvider', () => {
  beforeEach(() => {
    send.mockReset();
    region.mockReset().mockResolvedValue('us-east-1');
    created.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('refuses the Gemini default model, naming the key', () => {
    expect(() =>
      createBedrockProvider({ ...config, model: 'gemini-embedding-001' }),
    ).toThrow('requires config.embedding.model');
  });

  it('refuses a model of no known format', () => {
    expect(() =>
      createBedrockProvider({ ...config, model: 'amazon.titan-embed' }),
    ).toThrow('embedding.format is required');
  });

  it('refuses a region that differs from the profile ARN', () => {
    expect(() =>
      createBedrockProvider({
        ...config,
        region: 'us-east-1',
        inferenceProfileArn:
          'arn:aws:bedrock:us-west-2:123456789012:application-inference-profile/x',
      }),
    ).toThrow('differs from the region');
  });

  it('warns once that apiKey is ignored', () => {
    const warn = vi.fn();
    createBedrockProvider({ ...config, apiKey: 'k' }, {
      warn,
    } as unknown as pino.Logger);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][1]).toContain('embedding.apiKey is ignored');
  });

  it('defaults to 1536 dimensions and a 60 s timeout in the ARN region', () => {
    const provider = createBedrockProvider({
      provider: 'bedrock',
      model: 'cohere.embed-v4:0',
      inferenceProfileArn:
        'arn:aws:bedrock:eu-central-1:123456789012:application-inference-profile/x',
    });
    expect(provider.dimensions).toBe(1536);
    expect(created).toEqual([
      { region: 'eu-central-1', requestTimeoutMs: 60_000 },
    ]);
  });

  it('sends documents to the model id and returns the vectors', async () => {
    send.mockResolvedValueOnce(reply(2));
    const provider = createBedrockProvider(config, silent);
    await expect(provider.embed(['a', 'b'])).resolves.toEqual([
      [0, 0],
      [1, 1],
    ]);
    const command = send.mock.calls[0][0] as InvokeModelCommand;
    expect(command.input.modelId).toBe('us.cohere.embed-v4:0');
    expect(command.input.contentType).toBe('application/json');
    expect(sentBody(0)).toEqual({
      input_type: 'search_document',
      texts: ['a', 'b'],
      embedding_types: ['float'],
      output_dimension: 2,
      truncate: 'RIGHT',
    });
  });

  it('sends a query as search_query, to the profile ARN when set', async () => {
    send.mockResolvedValueOnce(reply(1));
    const arn =
      'arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/x';
    const provider = createBedrockProvider(
      { ...config, inferenceProfileArn: arn },
      silent,
    );
    await provider.embed(['q'], { inputType: 'query' });
    expect((send.mock.calls[0][0] as InvokeModelCommand).input.modelId).toBe(
      arn,
    );
    expect(sentBody(0).input_type).toBe('search_query');
  });

  it('splits a call into batchSize requests, in order', async () => {
    send
      .mockResolvedValueOnce(reply(2))
      .mockResolvedValueOnce(reply(2))
      .mockResolvedValueOnce(reply(1));
    const provider = createBedrockProvider({ ...config, batchSize: 2 }, silent);
    const vectors = await provider.embed(['a', 'b', 'c', 'd', 'e']);
    expect(vectors).toHaveLength(5);
    expect(send.mock.calls.map((_, i) => sentBody(i).texts)).toEqual([
      ['a', 'b'],
      ['c', 'd'],
      ['e'],
    ]);
  });

  it('refuses vectors of the wrong size or count', async () => {
    send.mockResolvedValueOnce(reply(1, 3));
    const provider = createBedrockProvider(config, silent);
    await expect(provider.embed(['a'])).rejects.toThrow(
      'invalid dimensions: expected 2, got 3',
    );
    send.mockResolvedValueOnce(reply(2));
    await expect(provider.embed(['a'])).rejects.toThrow(
      'returned 2 vectors for 1 texts',
    );
  });

  it('hands throttling to the limiter without retrying', async () => {
    send.mockRejectedValueOnce(sdkError('ThrottlingException', 429));
    const provider = createBedrockProvider(config, silent);
    const error = await provider.embed(['a']).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(EmbeddingRateLimitError);
    expect((error as EmbeddingRateLimitError).retryAfterMs).toBeUndefined();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retries a transient failure after beforeRetry', async () => {
    vi.useFakeTimers();
    send
      .mockRejectedValueOnce(sdkError('ServiceUnavailableException', 503))
      .mockResolvedValueOnce(reply(1));
    const beforeRetry = vi.fn(() => Promise.resolve());
    const provider = createBedrockProvider(config, silent);
    const result = provider.embed(['a'], { beforeRetry });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(result).resolves.toEqual([[0, 0]]);
    expect(send).toHaveBeenCalledTimes(2);
    expect(beforeRetry).toHaveBeenCalledTimes(1);
  });

  it('stops when beforeRetry rejects', async () => {
    vi.useFakeTimers();
    send.mockRejectedValue(sdkError('InternalServerException', 500));
    const unavailable = new EmbeddingUnavailableError('budget');
    const provider = createBedrockProvider(config, silent);
    const result = provider
      .embed(['a'], { beforeRetry: () => Promise.reject(unavailable) })
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(await result).toBe(unavailable);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not retry a permanent error, which carries its status', async () => {
    send.mockRejectedValueOnce(sdkError('AccessDeniedException', 403));
    const provider = createBedrockProvider(config, silent);
    const error = await provider.embed(['a']).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BedrockCallError);
    expect((error as BedrockCallError).status).toBe(403);
    expect(send).toHaveBeenCalledTimes(1);
  });

  describe('init (the start probe)', () => {
    it('embeds one text and checks its size', async () => {
      send.mockResolvedValueOnce(reply(1));
      const provider = createBedrockProvider(config, silent);
      await expect(provider.init?.()).resolves.toBeUndefined();
      expect(sentBody(0).texts).toHaveLength(1);
    });

    it('fails on a size the model ignores, naming the model and both sizes', async () => {
      send.mockResolvedValueOnce(reply(1, 1024));
      const provider = createBedrockProvider(config, silent);
      await expect(provider.init?.()).rejects.toThrow(
        'Bedrock embedding check failed for model "us.cohere.embed-v4:0": Bedrock embedding returned invalid dimensions: expected 2, got 1024',
      );
    });

    it.each([
      ['AccessDeniedException', 403],
      ['ValidationException', 400],
    ])('fails on %s', async (name, status) => {
      send.mockRejectedValueOnce(sdkError(name, status));
      const provider = createBedrockProvider(config, silent);
      await expect(provider.init?.()).rejects.toThrow(
        `Bedrock embedding check failed for model "us.cohere.embed-v4:0": Bedrock ${name}`,
      );
    });

    it.each([
      ['ThrottlingException', 429],
      ['ServiceUnavailableException', 503],
      ['TimeoutError', undefined],
    ])('only warns on %s', async (name, status) => {
      send.mockRejectedValueOnce(sdkError(name, status));
      const warn = vi.fn();
      const provider = createBedrockProvider(config, {
        warn,
      } as unknown as pino.Logger);
      await expect(provider.init?.()).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][1]).toContain('transient');
    });

    it('fails with no AWS region', async () => {
      region.mockRejectedValueOnce(new Error('Region is missing'));
      const provider = createBedrockProvider(config, silent);
      await expect(provider.init?.()).rejects.toThrow('has no AWS region');
      expect(send).not.toHaveBeenCalled();
    });
  });
});
