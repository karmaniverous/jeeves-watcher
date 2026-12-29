import { afterEach, describe, expect, it, vi } from 'vitest';

import { requestSource } from './requestSource';

const request = {
  name: 'app',
  url: 'http://127.0.0.1:1/t/1',
  headers: {},
  timeoutMs: 5000,
};

/** A JSON response whose body streams the given chunks. */
function streamed(chunks: Uint8Array[], headers: Record<string, string> = {}) {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.shift();
      if (next) controller.enqueue(next);
      else controller.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  const response = new Response(body, {
    status: 200,
    headers: { 'content-type': 'application/json', ...headers },
  });
  return { response, wasCancelled: () => cancelled };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('requestSource response size cap', () => {
  it(
    'stops reading a streamed body once it passes the cap',
    {
      meta: {
        harm: 'outage',
        catches: 'An answer without end from a source uses up the memory.',
      },
    },
    async () => {
      const chunk = new Uint8Array(4 * 1024 * 1024).fill(0x20);
      const { response, wasCancelled } = streamed([chunk, chunk, chunk, chunk]);
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response));

      const result = await requestSource(request);

      expect(result).toMatchObject({
        kind: 'error',
        code: 'source_unavailable',
        message: expect.stringContaining('response too large') as unknown,
      });
      expect(wasCancelled()).toBe(true);
    },
  );
});

describe('requestSource failures', () => {
  it.each([
    [{ code: 'ECONNREFUSED' }, 'network error (ECONNREFUSED)'],
    // Free text is never surfaced: it could echo the URL.
    [{ code: 'connect to http://secret.example failed' }, 'network error'],
    [undefined, 'network error'],
  ])(
    'reports a network failure with cause %j as %s',
    {
      meta: {
        harm: 'secrets',
        catches:
          "The issue of a failed request shows the source's address with the key in it.",
      },
    },
    async (cause, text) => {
      const failure = new TypeError('fetch failed', { cause });
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(failure));
      expect(await requestSource(request)).toEqual({
        kind: 'error',
        code: 'source_unavailable',
        message: `Source "app" callback failed: ${text}`,
      });
    },
  );

  it(
    'times out while the body is still streaming',
    {
      meta: {
        harm: 'outage',
        catches: 'A source that stops halfway holds a slot for good.',
      },
    },
    async () => {
      // Headers arrive at once; the body never finishes until the abort.
      const fetchStub = vi.fn((_url: string, init: RequestInit) => {
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode('{"userId":'));
            init.signal?.addEventListener('abort', () => {
              controller.error(new Error('aborted'));
            });
          },
        });
        return Promise.resolve(
          new Response(body, {
            status: 200,
            headers: { 'content-type': 'application/json' },
          }),
        );
      });
      vi.stubGlobal('fetch', fetchStub);
      expect(await requestSource({ ...request, timeoutMs: 50 })).toEqual({
        kind: 'error',
        code: 'source_unavailable',
        message: 'Source "app" callback timed out after 50 ms',
      });
    },
  );
});
