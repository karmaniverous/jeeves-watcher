import pino from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RootGitLock } from './RootGitLock';

const logger = pino({ level: 'silent' });

afterEach(() => {
  vi.useRealTimers();
});

describe('RootGitLock', () => {
  it(
    'releases when the work throws and returns the work result otherwise',
    {
      meta: {
        harm: 'outage',
        catches: 'After one git error nothing is committed any more.',
      },
    },
    async () => {
      const lock = new RootGitLock('/r', logger);

      await expect(
        lock.run('commit', () => Promise.reject(new Error('boom'))),
      ).rejects.toThrow('boom');
      await expect(lock.run('squash', () => Promise.resolve(42))).resolves.toBe(
        42,
      );
    },
  );
});
