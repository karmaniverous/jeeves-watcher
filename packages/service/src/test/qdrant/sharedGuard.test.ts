import { afterEach, describe, expect, it, vi } from 'vitest';

import { assertNotSharedQdrant } from './sharedGuard';

describe('assertNotSharedQdrant', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** Stub fetch to answer `/collections` with `names`. */
  function stubCollections(names: string[], status = 200) {
    const fetchMock = vi.fn(
      (_input: string | URL | Request, _init?: RequestInit) => {
        return Promise.resolve(
          Response.json(
            { result: { collections: names.map((name) => ({ name })) } },
            { status },
          ),
        );
      },
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  it(
    'refuses an instance with foreign collections',
    {
      meta: {
        harm: 'data-loss',
        catches: 'The tests run against a Qdrant that holds real data.',
      },
    },
    async () => {
      stubCollections(['jeeves_archive']);
      await expect(assertNotSharedQdrant('http://q', {})).rejects.toThrow(
        /Refusing to run tests/,
      );
    },
  );
});
