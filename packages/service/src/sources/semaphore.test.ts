import { describe, expect, it } from 'vitest';

import { Semaphore } from './semaphore';

describe('Semaphore', () => {
  it(
    'releases the slot when the task rejects',
    {
      meta: {
        harm: 'outage',
        catches: 'After a few failed requests a source is never asked again.',
      },
    },
    async () => {
      const sem = new Semaphore(1);
      await expect(
        sem.run(() => Promise.reject(new Error('boom'))),
      ).rejects.toThrow('boom');
      expect(await sem.run(() => Promise.resolve('next'))).toBe('next');
    },
  );
});
