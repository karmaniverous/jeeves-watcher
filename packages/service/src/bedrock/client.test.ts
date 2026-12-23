/**
 * @module bedrock/client.test
 * Bedrock region resolution (key, profile ARN, SDK) and the cached client factory (no SDK retries, per-request timeout).
 */

import { Agent } from 'node:https';

import { NodeHttpHandler } from '@smithy/node-http-handler';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  BEDROCK_MAX_SOCKETS,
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
    expect(resolveBedrockRegion({}, 'embedding', {})).toBeUndefined();
    expect(
      resolveBedrockRegion({ inferenceProfileArn: 'arn:aws:bedrock' }, 'x', {}),
    ).toBeUndefined();
  });

  it('falls back to AWS_DEFAULT_REGION, which the SDK ignores, unless AWS_REGION is set', () => {
    expect(
      resolveBedrockRegion({}, 'embedding', {
        AWS_DEFAULT_REGION: 'eu-west-1',
      }),
    ).toBe('eu-west-1');
    expect(
      resolveBedrockRegion({}, 'embedding', { AWS_DEFAULT_REGION: '' }),
    ).toBeUndefined();
    expect(
      resolveBedrockRegion({}, 'embedding', {
        AWS_REGION: 'us-east-1',
        AWS_DEFAULT_REGION: 'eu-west-1',
      }),
    ).toBeUndefined();
    expect(
      resolveBedrockRegion({ region: 'ap-south-1' }, 'embedding', {
        AWS_DEFAULT_REGION: 'eu-west-1',
      }),
    ).toBe('ap-south-1');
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
    // HTTP/1.1 on a keep-alive pool (the SDK's default here is one HTTP/2
    // connection for the whole process), with the timeout.
    const handler = a.config.requestHandler;
    expect(handler).toBeInstanceOf(NodeHttpHandler);
    const { configProvider } = handler as unknown as {
      configProvider: Promise<{ requestTimeout: number; httpsAgent: Agent }>;
    };
    const resolved = await configProvider;
    expect(resolved.requestTimeout).toBe(1000);
    expect(resolved.httpsAgent).toBeInstanceOf(Agent);
    expect(resolved.httpsAgent.maxSockets).toBe(BEDROCK_MAX_SOCKETS);
    expect(
      (resolved.httpsAgent as Agent & { keepAlive: boolean }).keepAlive,
    ).toBe(true);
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
