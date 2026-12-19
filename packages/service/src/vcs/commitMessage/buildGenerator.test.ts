/**
 * @module vcs/commitMessage/buildGenerator.test
 * Building a root's generator from settings: disabled and unknown providers give none; anthropic needs a key and calls the Messages API with the configured budget; bedrock ignores apiKey with a warning, needs a Bedrock model id or an ARN and a region, uses a 15 s client and sends the ARN as the model id. Mocks the key lookup, the Bedrock client factory and fetch.
 */

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type * as BedrockClientModule from '../../bedrock/client';
import { buildCommitMessageGenerator } from './buildGenerator';
import type { CommitMessageSettings } from './settings';

const { send, region, created, apiKey } = vi.hoisted(() => ({
  send: vi.fn(),
  region: vi.fn(),
  created: [] as unknown[],
  apiKey: vi.fn(),
}));

vi.mock('../../bedrock/client', async (importOriginal) => {
  const actual = await importOriginal<typeof BedrockClientModule>();
  return {
    ...actual,
    createBedrockClient: (options: unknown) => {
      created.push(options);
      return { send, config: { region } };
    },
  };
});
vi.mock('../resolveCommitMessageApiKey', () => ({
  resolveCommitMessageApiKey: apiKey,
}));

const ARN =
  'arn:aws:bedrock:eu-west-1:123456789012:application-inference-profile/abc';

/** Settings with these overrides. */
function settings(
  overrides: Partial<CommitMessageSettings> = {},
): CommitMessageSettings {
  return {
    enabled: true,
    provider: 'anthropic',
    model: 'claude-haiku-5-5',
    maxTokens: 1024,
    ...overrides,
  };
}

/** A silent logger with a spied `warn`. */
function spied() {
  const logger = pino({ level: 'silent' });
  return { logger, warn: vi.spyOn(logger, 'warn') };
}

describe('buildCommitMessageGenerator', () => {
  beforeEach(() => {
    send.mockReset();
    region.mockReset().mockResolvedValue('us-east-1');
    apiKey.mockReset();
    created.length = 0;
    vi.stubGlobal('fetch', vi.fn<typeof fetch>());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds none when disabled, without looking up a key', async () => {
    const { logger } = spied();
    expect(
      await buildCommitMessageGenerator(settings({ enabled: false }), logger),
    ).toBeUndefined();
    expect(apiKey).not.toHaveBeenCalled();
  });

  it('builds none and warns for an unknown provider', async () => {
    const { logger, warn } = spied();
    expect(
      await buildCommitMessageGenerator(
        settings({ provider: 'openai' }),
        logger,
      ),
    ).toBeUndefined();
    expect(warn).toHaveBeenCalledWith(
      { provider: 'openai' },
      expect.stringContaining('Unsupported commit message provider'),
    );
  });

  describe('anthropic', () => {
    it('builds none when no key resolves', async () => {
      apiKey.mockReturnValue(undefined);
      const { logger } = spied();
      expect(
        await buildCommitMessageGenerator(settings({ apiKey: 'x' }), logger),
      ).toBeUndefined();
      expect(apiKey).toHaveBeenCalledWith('anthropic', 'x', logger);
    });

    it('calls the Messages API with the model, budget and request fields', async () => {
      apiKey.mockReturnValue('resolved-key');
      vi.mocked(fetch).mockResolvedValueOnce(
        new Response(
          JSON.stringify({ content: [{ type: 'text', text: 'Hi' }] }),
        ),
      );
      const generator = await buildCommitMessageGenerator(
        settings({
          maxTokens: 300,
          requestFields: { thinking: { type: 'disabled' } },
        }),
        spied().logger,
      );

      expect(await generator?.generate(['a'], 'd')).toBe('Hi');
      const [, init] = vi.mocked(fetch).mock.calls[0];
      expect((init?.headers as Record<string, string>)['x-api-key']).toBe(
        'resolved-key',
      );
      expect(JSON.parse(init?.body as string)).toMatchObject({
        model: 'claude-haiku-5-5',
        max_tokens: 300,
        thinking: { type: 'disabled' },
      });
    });
  });

  describe('bedrock', () => {
    it('never looks up a key, and warns once that apiKey is ignored', async () => {
      const { logger, warn } = spied();
      const generator = await buildCommitMessageGenerator(
        settings({
          provider: 'bedrock',
          model: 'us.anthropic.claude-haiku-5-5',
          apiKey: 'set',
        }),
        logger,
      );
      expect(generator).toBeDefined();
      expect(apiKey).not.toHaveBeenCalled();
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        { key: 'vcs.commitMessage.apiKey' },
        expect.stringContaining('ignored'),
      );
    });

    it('builds none, naming the key, for a model that is not a Bedrock id', async () => {
      const { logger, warn } = spied();
      expect(
        await buildCommitMessageGenerator(
          settings({ provider: 'bedrock' }),
          logger,
        ),
      ).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        { model: 'claude-haiku-5-5' },
        expect.stringContaining('vcs.commitMessage.model'),
      );
      expect(created).toEqual([]);
    });

    it('accepts any model when an ARN is set, and sends the ARN as the model id', async () => {
      send.mockResolvedValue({
        output: { message: { content: [{ text: 'Msg' }] } },
      });
      const generator = await buildCommitMessageGenerator(
        settings({
          provider: 'bedrock',
          inferenceProfileArn: ARN,
          maxTokens: 77,
          requestFields: { thinking: { type: 'disabled' } },
        }),
        spied().logger,
      );

      expect(await generator?.generate(['a'], 'd')).toBe('Msg');
      expect(created).toEqual([
        { region: 'eu-west-1', requestTimeoutMs: 15_000 },
      ]);
      const { input } = send.mock.calls[0][0] as {
        input: Record<string, unknown>;
      };
      expect(input).toMatchObject({
        modelId: ARN,
        inferenceConfig: { maxTokens: 77 },
        additionalModelRequestFields: { thinking: { type: 'disabled' } },
      });
    });

    it('names the ARN key when the profile answers 404', async () => {
      send.mockRejectedValue(
        Object.assign(new Error('gone'), {
          name: 'ResourceNotFoundException',
          $metadata: { httpStatusCode: 404 },
        }),
      );
      const { logger, warn } = spied();
      const generator = await buildCommitMessageGenerator(
        settings({
          provider: 'bedrock',
          inferenceProfileArn: `${ARN}-404`,
        }),
        logger,
      );

      expect(await generator?.generate(['a'], 'd')).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({
          model: `${ARN}-404`,
          configKey: 'vcs.commitMessage.inferenceProfileArn',
        }),
        expect.any(String),
      );
    });

    it('uses the region key when set', async () => {
      await buildCommitMessageGenerator(
        settings({ provider: 'bedrock', model: 'm.x', region: 'ap-south-1' }),
        spied().logger,
      );
      expect(created).toEqual([
        { region: 'ap-south-1', requestTimeoutMs: 15_000 },
      ]);
    });

    it('builds none and warns when no region resolves', async () => {
      region.mockResolvedValue(undefined);
      const { logger, warn } = spied();
      expect(
        await buildCommitMessageGenerator(
          settings({ provider: 'bedrock', model: 'm.x' }),
          logger,
        ),
      ).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('no AWS region'),
      );
    });

    it('builds none and warns when the region and ARN disagree', async () => {
      const { logger, warn } = spied();
      expect(
        await buildCommitMessageGenerator(
          settings({
            provider: 'bedrock',
            region: 'us-east-1',
            inferenceProfileArn: ARN,
          }),
          logger,
        ),
      ).toBeUndefined();
      expect(warn).toHaveBeenCalledWith(
        expect.objectContaining({ err: expect.anything() as unknown }),
        'Commit messages use template messages',
      );
      expect(created).toEqual([]);
    });
  });
});
