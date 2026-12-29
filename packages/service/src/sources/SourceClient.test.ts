import { sourcesConfigSchema } from '@karmaniverous/jeeves-watcher-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  startStubSourceServer,
  type StubSourceServer,
} from '../test/harness/stubSource';
import { SourceClient } from './SourceClient';
import { SourceReferenceError, type SourceRetrievalResult } from './types';

const SECRET = 's3cret-token-value';

let stub: StubSourceServer;

function client(overrides: Record<string, unknown> = {}): SourceClient {
  return new SourceClient(
    sourcesConfigSchema.parse({
      app: {
        url: `${stub.url}/t/{id}`,
        headers: { authorization: `Bearer ${SECRET}`, 'x-tenant': 'app' },
        timeoutMs: 1000,
        ...overrides,
      },
      other: { url: `${stub.url}/o/{id}?v=1` },
    }),
  );
}

async function rejectionOf(
  promise: Promise<unknown>,
): Promise<SourceReferenceError> {
  try {
    await promise;
  } catch (err) {
    if (err instanceof SourceReferenceError) return err;
    throw err;
  }
  throw new Error('expected a SourceReferenceError');
}

function expectError(result: SourceRetrievalResult, code: string): string {
  expect(result.kind).toBe('error');
  if (result.kind !== 'error') return '';
  expect(result.code).toBe(code);
  expect(result.message).not.toContain(SECRET);
  expect(result.message).not.toContain(stub.url);
  return result.message;
}

beforeEach(async () => {
  stub = await startStubSourceServer();
});

afterEach(async () => {
  await stub.close();
});

describe('SourceClient outcomes', () => {
  it(
    'does not follow redirects',
    {
      meta: {
        harm: 'secrets',
        catches:
          'A source that redirects gets the configured key sent to another host.',
      },
    },
    async () => {
      stub.route('/t/x', { status: 302, headers: { location: '/elsewhere' } });
      stub.route('/elsewhere', { body: { leaked: true } });

      const message = expectError(
        await client().retrieve('app://x'),
        'source_unavailable',
      );

      expect(message).toContain('302');
      expect(stub.requests.map((r) => r.path)).toEqual(['/t/x']);
    },
  );
});

describe('SourceClient URL building', () => {
  it.each([
    ['nope://x', 'unknown_source'],
    ['app://a b', 'invalid_reference'],
    ['app:x', 'invalid_reference'],
    ['app://../admin', 'invalid_id'],
    ['app://a/../../admin', 'invalid_id'],
    ['app://a//b', 'invalid_id'],
    ['app://a/', 'invalid_id'],
    ['app://./a', 'invalid_id'],
  ])(
    'rejects %j as %s without a request',
    {
      meta: {
        harm: 'access',
        catches:
          'A document name with .. in it reaches other addresses of the source with the configured key.',
      },
    },
    async (ref, code) => {
      const sources = client();
      expect((await rejectionOf(sources.retrieve(ref))).code).toBe(code);
      expect(() => sources.resolve(ref)).toThrow(SourceReferenceError);
      expect(stub.requests).toHaveLength(0);
    },
  );
});
