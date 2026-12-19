/**
 * @module embedding/bedrockProvider.probe.test
 * The Bedrock embedding provider's start probe (Design 2): one text embedded and its size checked; a permanent failure fails the start naming the model; a transient one only warns; no AWS region fails before any request.
 */

import type { InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import type pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type * as BedrockClientModule from '../bedrock/client';
import { createBedrockProvider } from './bedrockProvider';
import { config, reply, sdkError, silent } from './bedrockTestHelpers';

const { send, region } = vi.hoisted(() => ({
  send: vi.fn(),
  region: vi.fn(),
}));

vi.mock('../bedrock/client', async (importOriginal) => {
  const actual = await importOriginal<typeof BedrockClientModule>();
  return {
    ...actual,
    createBedrockClient: () => ({ send, config: { region } }),
  };
});

/** The parsed body of the n-th request. */
function sentBody(n: number): Record<string, unknown> {
  const command = send.mock.calls[n][0] as InvokeModelCommand;
  return JSON.parse(command.input.body as string) as Record<string, unknown>;
}

describe('createBedrockProvider', () => {
  beforeEach(() => {
    send.mockReset();
    region.mockReset().mockResolvedValue('us-east-1');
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
