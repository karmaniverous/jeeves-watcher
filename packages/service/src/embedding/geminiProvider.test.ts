import { EventEmitter } from 'node:events';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { EmbeddingConfig } from '../config/types';
import { stub } from '../test/stub';
import { createGeminiProvider } from './geminiProvider';

interface FakeResponse {
  status: number;
  body: string;
  headers?: Record<string, string>;
}

const { responses, request, bodies } = vi.hoisted(() => {
  const responses: FakeResponse[] = [];
  const request = vi.fn();
  const bodies: string[] = [];
  return { responses, request, bodies };
});

vi.mock('node:https', () => ({
  default: {
    Agent: vi.fn(),
    request,
  },
}));

function installFakeRequest() {
  request.mockImplementation(
    (_options: unknown, onResponse: (res: EventEmitter) => void) => {
      const req = new EventEmitter() as EventEmitter & {
        write: (body: string) => void;
        end: () => void;
      };
      req.write = (body) => {
        bodies.push(body);
      };
      req.end = () => {
        const next = responses.shift() ?? { status: 500, body: 'no response' };
        const res = Object.assign(new EventEmitter(), {
          statusCode: next.status,
          headers: next.headers ?? {},
        });
        onResponse(res);
        res.emit('data', Buffer.from(next.body));
        res.emit('end');
      };
      return req;
    },
  );
}

const config = stub<EmbeddingConfig>({
  provider: 'gemini',
  model: 'gemini-embedding-001',
  dimensions: 2,
  apiKey: 'test-key',
});

const okBody = JSON.stringify({
  embeddings: [{ values: [0.1, 0.2] }],
});

describe('createGeminiProvider', () => {
  beforeEach(() => {
    responses.length = 0;
    bodies.length = 0;
    request.mockReset();
    installFakeRequest();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it(
    'refuses an answer with another number of vectors than texts',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'An answer with a vector missing gives every later text the vector of another one.',
      },
    },
    async () => {
      responses.push({ status: 200, body: okBody });
      const provider = createGeminiProvider(config);
      await expect(provider.embed(['a', 'b'])).rejects.toThrow(
        'Gemini embedding returned 1 vectors for 2 texts',
      );
    },
  );
});
