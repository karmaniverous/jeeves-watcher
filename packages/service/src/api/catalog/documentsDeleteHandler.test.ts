import Fastify, { type FastifyInstance } from 'fastify';
import pino from 'pino';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { DocumentLocks } from '../../processor/DocumentLocks';
import type { SourceOperationsInterface } from '../../processor/SourceOperations';
import { registerCatalogEntries } from '../../test/catalogRoutes';
import { onePointPage } from '../../test/onePointPages';
import { stub } from '../../test/stub';
import type { ScrolledPoint } from '../../vectorStore';
import { createCatalogDocumentsDeleteHandler } from './documentsDeleteHandler';

const logger = pino({ level: 'silent' });

/** A tiny in-memory "collection" that evaluates the filters this route builds. */
const points = new Map<string, Record<string, unknown>>();

function matches(
  payload: Record<string, unknown>,
  filter: Record<string, unknown>,
): boolean {
  const must = (filter.must ?? []) as Record<string, unknown>[];
  const mustNot = (filter.must_not ?? []) as Record<string, unknown>[];
  const cond = (c: Record<string, unknown>): boolean => {
    if ('is_empty' in c) {
      const v = payload[(c.is_empty as { key: string }).key];
      return v === undefined || v === null || v === '';
    }
    if ('key' in c) {
      const v = payload[c.key as string];
      const m = c.match as { any?: unknown[]; value?: unknown };
      return m.any ? m.any.includes(v) : v === m.value;
    }
    return matches(payload, c);
  };
  return must.every(cond) && !mustNot.some(cond);
}

const vectorStore = {
  scrollPage: vi.fn(
    (
      filter?: Record<string, unknown>,
      _limit?: number,
      cursor?: string | number,
    ) =>
      Promise.resolve(
        onePointPage(
          [...points]
            .filter(([, p]) => matches(p, filter ?? {}))
            .map(([id, payload]): ScrolledPoint => ({ id, payload })),
          cursor,
        ),
      ),
  ),
  delete: vi.fn((ids: string[]) => {
    for (const id of ids) points.delete(id);
    return Promise.resolve();
  }),
};
const enrichmentStore = { delete: vi.fn() };
const issuesManager = { clear: vi.fn() };
const locks = new DocumentLocks(logger);
const processor = {
  sourceOperations: () =>
    stub<SourceOperationsInterface>({
      withLock: (ref, operation, work, options) =>
        locks.run(ref, operation, work, options),
    }),
};

/** A promise with its resolver. */
function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const app: FastifyInstance = Fastify({ logger: false });
beforeAll(async () => {
  await registerCatalogEntries(app, {
    deleteDocuments: createCatalogDocumentsDeleteHandler({
      vectorStore,
      processor,
      lockWaitMs: 500,
      enrichmentStore,
      issuesManager,
      logger,
    }),
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  points.clear();
  points.set('a0', { source: 'app://a', user_id: 'u1' });
  points.set('a1', { source: 'app://a', user_id: 'u1' });
  points.set('b0', { source: 'app://b', user_id: 'u2' });
  points.set('f0', { file_path: 'c:/docs/a.md', user_id: 'u1' });
});

afterAll(async () => {
  await app.close();
});

async function post(payload: unknown) {
  const res = await app.inject({
    method: 'POST',
    url: '/documents/delete',
    payload: payload as object,
  });
  return { status: res.statusCode, body: res.json<Record<string, unknown>>() };
}

describe('POST /documents/delete', () => {
  it(
    'deletes every match, over several pages',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A delete by filter stops after the first page of points and reports success.',
      },
    },
    async () => {
      const { body } = await post({
        filter: { must: [{ key: 'user_id', match: { any: ['u1', 'u2'] } }] },
      });
      expect(body).toEqual({ deleted: 2 });
      expect([...points.keys()]).toEqual(['f0']);
    },
  );

  it(
    'refuses a filter without a condition',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The route does not check its body, so an empty filter deletes every source document.',
      },
    },
    async () => {
      expect((await post({ filter: { must: [] } })).status).toBe(400);
      expect(points.size).toBe(4);
    },
  );

  it(
    'answers 503 with Retry-After: 10 when a document stays locked, keeping documents already deleted (D118)',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'A delete that skipped a document in use reports success.',
      },
    },
    async () => {
      const gate = deferred();
      const holder = locks.run('app://b', 'process', () => gate.promise);
      const res = await app.inject({
        method: 'POST',
        url: '/documents/delete',
        payload: { sources: ['app://a', 'app://b'] },
      });
      expect(res.statusCode).toBe(503);
      expect(res.headers['retry-after']).toBe('10');
      expect(res.json()).toEqual({
        statusCode: 503,
        code: 'WATCHER_NOT_AVAILABLE',
        error: 'Service Unavailable',
        message: 'The document is being processed; retry after 10 s.',
      });
      // app://a was deleted before app://b's wait ran out.
      expect([...points.keys()]).toEqual(['b0', 'f0']);
      expect(issuesManager.clear.mock.calls).toEqual([['app://a']]);
      gate.resolve();
      await holder;
      const retry = await post({ sources: ['app://a', 'app://b'] });
      expect(retry).toEqual({ status: 200, body: { deleted: 1 } });
      expect([...points.keys()]).toEqual(['f0']);
    },
  );

  it(
    'can never delete file points (a file_path filter)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A delete by filter removes files from the index as well as the documents it is meant for.',
      },
    },
    async () => {
      await post({
        filter: {
          must: [{ key: 'file_path', match: { value: 'c:/docs/a.md' } }],
        },
      });
      expect(points.has('f0')).toBe(true);
      const sent = vectorStore.scrollPage.mock.calls[0]?.[0];
      expect(sent).toMatchObject({
        must: expect.arrayContaining([
          { is_empty: { key: 'file_path' } },
        ]) as unknown,
        must_not: [{ is_empty: { key: 'source' } }],
      });
    },
  );

  it.each([
    ['the sources form', { sources: ['app://a'] }],
    [
      'the filter form',
      { filter: { must: [{ key: 'user_id', match: { value: 'u1' } }] } },
    ],
  ])(
    'never deletes a legacy file point carrying a rule-written source (%s)',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A delete removes a file from the index because a rule gave it a source field.',
      },
    },
    async (_label, payload) => {
      points.set('l0', {
        file_path: 'c:/docs/legacy.md',
        source: 'app://a',
        user_id: 'u1',
      });
      const { body } = await post(payload);
      expect(body).toEqual({ deleted: 1 });
      expect(points.has('l0')).toBe(true);
      expect(points.has('a0')).toBe(false);
    },
  );
});
