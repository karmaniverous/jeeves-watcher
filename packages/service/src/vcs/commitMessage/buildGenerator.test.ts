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

  it(
    'builds none when disabled, without looking up a key',
    {
      meta: {
        harm: 'money',
        catches:
          'Commit messages are written by a paid model although that is switched off.',
      },
    },
    async () => {
      const { logger } = spied();
      expect(
        await buildCommitMessageGenerator(settings({ enabled: false }), logger),
      ).toBeUndefined();
      expect(apiKey).not.toHaveBeenCalled();
    },
  );
});
