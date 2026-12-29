import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';

import { PeriodicReconcile } from './PeriodicReconcile';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PeriodicReconcile', () => {
  it(
    'reports a rejected run and schedules the next',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'After one failed check missed changes are never picked up again.',
      },
    },
    async () => {
      vi.setSystemTime(0);
      const onRunError = vi.fn();
      const periodic = new PeriodicReconcile({
        roots: ['a'],
        intervalMs: () => 100,
        run: () => Promise.reject(new Error('renew failed')),
        onRunError,
      });
      periodic.arm('a');
      await vi.advanceTimersByTimeAsync(250);
      expect(onRunError).toHaveBeenCalledTimes(2);
      expect(onRunError).toHaveBeenCalledWith('a', expect.any(Error));
      periodic.stop();
    },
  );
});
