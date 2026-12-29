import { afterEach, describe, expect, it, vi } from 'vitest';

import { clearCollection } from './qdrant';

describe('dropCollection URL guard', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it(
    'clearCollection refuses a non-test collection without sending a request',
    {
      meta: { harm: 'data-loss', catches: 'A test empties a real collection.' },
    },
    async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      await expect(clearCollection('production_docs')).rejects.toThrow(
        /Refusing to touch non-test collection/,
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    },
  );
});
