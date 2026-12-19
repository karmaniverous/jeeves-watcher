/**
 * @module schemas/vcsCommitMessage.test
 * The `vcs.commitMessage` schema: defaults, the Bedrock keys, `maxTokens`, and the load-time refusals (an Anthropic request field the watcher sets, a region that disagrees with the ARN).
 */

import { describe, expect, it } from 'vitest';

import { VCS_DEFAULTS } from '../defaults.js';
import { vcsCommitMessageConfigSchema } from './vcsCommitMessage.js';

const ARN =
  'arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/abc';

describe('vcsCommitMessageConfigSchema', () => {
  it('leaves maxTokens unset; its default is 1024 (D219)', () => {
    const parsed = vcsCommitMessageConfigSchema.parse({});
    expect(parsed.maxTokens).toBeUndefined();
    expect(parsed.requestFields).toBeUndefined();
    expect(VCS_DEFAULTS.commitMessage.maxTokens).toBe(1024);
  });

  it('accepts the Bedrock keys', () => {
    const parsed = vcsCommitMessageConfigSchema.parse({
      provider: 'bedrock',
      model: 'us.anthropic.claude-haiku-5-5',
      region: 'us-east-1',
      inferenceProfileArn: ARN,
      maxTokens: 512,
      requestFields: { thinking: { type: 'disabled' } },
    });
    expect(parsed.inferenceProfileArn).toBe(ARN);
    expect(parsed.requestFields).toEqual({ thinking: { type: 'disabled' } });
  });

  it.each([0, -1, 1.5])('refuses maxTokens %s', (maxTokens) => {
    expect(vcsCommitMessageConfigSchema.safeParse({ maxTokens }).success).toBe(
      false,
    );
  });

  it('refuses an ARN that is not a Bedrock ARN', () => {
    const result = vcsCommitMessageConfigSchema.safeParse({
      inferenceProfileArn: 'arn:aws:s3:::bucket',
    });
    expect(result.success).toBe(false);
  });

  it.each(['model', 'max_tokens', 'system', 'messages'])(
    'refuses requestFields.%s for anthropic, naming the key',
    (key) => {
      const result = vcsCommitMessageConfigSchema.safeParse({
        requestFields: { [key]: 'x', thinking: { type: 'disabled' } },
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toHaveLength(1);
      expect(result.error?.issues[0].path).toEqual(['requestFields', key]);
      expect(result.error?.issues[0].message).toContain(`"${key}"`);
    },
  );

  it('lets bedrock requestFields use any key', () => {
    const result = vcsCommitMessageConfigSchema.safeParse({
      provider: 'bedrock',
      requestFields: { system: 'x' },
    });
    expect(result.success).toBe(true);
  });

  it('refuses a region that differs from the ARN, naming both', () => {
    const result = vcsCommitMessageConfigSchema.safeParse({
      provider: 'bedrock',
      region: 'eu-west-1',
      inferenceProfileArn: ARN,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['region']);
    expect(result.error?.issues[0].message).toContain('"eu-west-1"');
    expect(result.error?.issues[0].message).toContain('"us-east-1"');
  });

  it('accepts a region that matches the ARN', () => {
    expect(
      vcsCommitMessageConfigSchema.safeParse({
        provider: 'bedrock',
        region: 'us-east-1',
        inferenceProfileArn: ARN,
      }).success,
    ).toBe(true);
  });
});
