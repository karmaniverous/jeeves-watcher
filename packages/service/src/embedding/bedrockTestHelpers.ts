/**
 * @module embedding/bedrockTestHelpers
 * Test helpers for the Bedrock embedding provider: a silent logger, a config, response bodies of vectors and AWS SDK-shaped errors. Test-only; no I/O.
 */

import pino from 'pino';

import type { EmbeddingConfig } from '../config/types';

/** A logger that logs nothing. */
export const silent = pino({ level: 'silent' });

/** A Bedrock embedding config of 2 dimensions. */
export const config = {
  provider: 'bedrock',
  model: 'us.cohere.embed-v4:0',
  dimensions: 2,
} as EmbeddingConfig;

/** A response body holding `count` vectors of `size`. */
export function reply(count: number, size = 2) {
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
export function sdkError(name: string, status?: number): Error {
  return Object.assign(new Error(`${name} raised`), {
    name,
    $metadata: status === undefined ? {} : { httpStatusCode: status },
  });
}
