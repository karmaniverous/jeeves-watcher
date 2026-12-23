/**
 * @module bedrock/client
 * The one place a Bedrock runtime client is built (0.24.0 Design 1): region resolution, no SDK retries, a per-request timeout, HTTP/1.1 keep-alive sockets; clients cached by region and timeout for the process.
 */

import { Agent } from 'node:https';

import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { NodeHttpHandler } from '@smithy/node-http-handler';

/** Longest wait for a TCP and TLS connection to Bedrock. */
const CONNECTION_TIMEOUT_MS = 10_000;

/** Most sockets a client keeps open to Bedrock at once. */
export const BEDROCK_MAX_SOCKETS = 50;

/** The Bedrock keys of a config section. */
export interface BedrockLocation {
  /** Configured AWS region. */
  region?: string;
  /** Configured application inference profile ARN. */
  inferenceProfileArn?: string;
}

/** Options of {@link createBedrockClient}. */
export interface BedrockClientOptions {
  /** AWS region; when absent, the SDK resolves it (env, profile). */
  region?: string;
  /** Per-request timeout in ms. */
  requestTimeoutMs: number;
}

/** The region inside a Bedrock ARN (`arn:aws:bedrock:<region>:…`). */
function arnRegion(arn: string): string | undefined {
  const region = arn.split(':')[3];
  return region ? region : undefined;
}

/**
 * The region a Bedrock section uses: its `region` key, else the region of
 * its `inferenceProfileArn`, else `AWS_DEFAULT_REGION` when `AWS_REGION` is
 * unset (the JS SDK reads only `AWS_REGION`), else none (the SDK resolves
 * one: `AWS_REGION`, the profile, EC2 instance metadata).
 *
 * @param location - The section's `region` and `inferenceProfileArn`.
 * @param section - The config section, for the error message.
 * @param env - The environment (tests).
 * @returns The region, or `undefined` when the SDK should resolve it.
 * @throws When `region` and the ARN's region differ.
 */
export function resolveBedrockRegion(
  location: BedrockLocation,
  section: string,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const fromArn = location.inferenceProfileArn
    ? arnRegion(location.inferenceProfileArn)
    : undefined;
  if (location.region && fromArn && location.region !== fromArn) {
    throw new Error(
      `${section}.region "${location.region}" differs from the region of ${section}.inferenceProfileArn ("${fromArn}")`,
    );
  }
  const fromEnv = env.AWS_REGION ? undefined : env.AWS_DEFAULT_REGION;
  return location.region ?? fromArn ?? (fromEnv === '' ? undefined : fromEnv);
}

const clients = new Map<string, BedrockRuntimeClient>();

/**
 * A Bedrock runtime client for a region and timeout, built once per process.
 * Credentials come from the SDK's default chain; `maxAttempts: 1` leaves
 * retries and back-off to the watcher. Requests go over HTTP/1.1 on a
 * keep-alive pool: the SDK's default handler for these options is HTTP/2,
 * which puts every request of the process on one connection, so requests
 * queue there after signing (slow fills, expired signatures).
 *
 * @param options - Region and request timeout.
 * @returns The cached client.
 */
export function createBedrockClient(
  options: BedrockClientOptions,
): BedrockRuntimeClient {
  const key = `${options.region ?? ''}|${String(options.requestTimeoutMs)}`;
  let client = clients.get(key);
  if (!client) {
    client = new BedrockRuntimeClient({
      ...(options.region ? { region: options.region } : {}),
      maxAttempts: 1,
      requestHandler: new NodeHttpHandler({
        requestTimeout: options.requestTimeoutMs,
        connectionTimeout: CONNECTION_TIMEOUT_MS,
        httpsAgent: new Agent({
          keepAlive: true,
          maxSockets: BEDROCK_MAX_SOCKETS,
        }),
      }),
    });
    clients.set(key, client);
  }
  return client;
}

/**
 * The region a client sends to: configured, or resolved by the SDK.
 *
 * @param client - A Bedrock runtime client.
 * @returns The resolved region, or `undefined` when there is none.
 */
export async function clientRegion(
  client: BedrockRuntimeClient,
): Promise<string | undefined> {
  try {
    const region = await client.config.region();
    return region ? region : undefined;
  } catch {
    return undefined;
  }
}
