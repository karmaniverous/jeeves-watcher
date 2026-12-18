/**
 * @module bedrock/client.test
 * Bedrock region resolution (key, profile ARN, SDK) and the cached client factory (no SDK retries, per-request timeout).
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  clientRegion,
  createBedrockClient,
  resolveBedrockRegion,
} from './client';

const ARN =
  'arn:aws:bedrock:us-west-2:123456789012:application-inference-profile/abc';

describe('resolveBedrockRegion', () => {
  it('prefers the region key', () => {
    expect(resolveBedrockRegion({ region: 'eu-west-1' }, 'embedding')).toBe(
      'eu-west-1',
    );
  });

  it('falls back to the profile ARN region', () => {
    expect(
      resolveBedrockRegion({ inferenceProfileArn: ARN }, 'embedding'),
    ).toBe('us-west-2');
  });

  it('accepts a key that matches the ARN', () => {
    expect(
      resolveBedrockRegion(
        { region: 'us-west-2', inferenceProfileArn: ARN },
        'embedding',
      ),
    ).toBe('us-west-2');
  });

  it('leaves the region to the SDK when neither is set', () => {
    expect(resolveBedrockRegion({}, 'embedding')).toBeUndefined();
    expect(
      resolveBedrockRegion({ inferenceProfileArn: 'arn:aws:bedrock' }, 'x'),
    ).toBeUndefined();
  });

  it('refuses a key that differs from the ARN, naming both', () => {
    expect(() =>
      resolveBedrockRegion(
        { region: 'us-east-1', inferenceProfileArn: ARN },
        'embedding',
      ),
    ).toThrow(
      'embedding.region "us-east-1" differs from the region of embedding.inferenceProfileArn ("us-west-2")',
    );
  });
});

describe('createBedrockClient', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('builds one client per region and timeout, without SDK retries', async () => {
    const a = createBedrockClient({
      region: 'ap-south-1',
      requestTimeoutMs: 1000,
    });
    expect(
      createBedrockClient({ region: 'ap-south-1', requestTimeoutMs: 1000 }),
    ).toBe(a);
    expect(
      createBedrockClient({ region: 'ap-south-1', requestTimeoutMs: 2000 }),
    ).not.toBe(a);
    expect(await a.config.maxAttempts()).toBe(1);
    expect(await clientRegion(a)).toBe('ap-south-1');
  });

  it('reports no region when the SDK resolves none', async () => {
    vi.stubEnv('AWS_REGION', '');
    vi.stubEnv('AWS_DEFAULT_REGION', '');
    vi.stubEnv('AWS_PROFILE', 'jeeves-watcher-test-no-such-profile');
    vi.stubEnv('AWS_CONFIG_FILE', '/nonexistent/aws-config');
    const client = createBedrockClient({ requestTimeoutMs: 3000 });
    expect(await clientRegion(client)).toBeUndefined();
  });
});
