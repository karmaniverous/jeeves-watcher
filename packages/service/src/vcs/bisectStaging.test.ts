import { describe, expect, it, vi } from 'vitest';

import { stageWithBisection, type StagingAttempt } from './bisectStaging';
import { GitTimeoutError } from './gitProcess';

const timeout = () => new GitTimeoutError('git add', 1, 0, 1, false);
const paths = (n: number) =>
  Array.from({ length: n }, (_, i) => `p${String(i)}`);

describe('stageWithBisection', () => {
  it(
    'splits around a path that always times out and re-queues only it',
    {
      meta: {
        harm: 'outage',
        catches:
          'One file git cannot handle keeps all the others from being committed.',
      },
    },
    async () => {
      const attempt = vi.fn<StagingAttempt>((batch) =>
        batch.includes('p2') ? Promise.reject(timeout()) : Promise.resolve([]),
      );
      const onTimeout = vi.fn();

      const result = await stageWithBisection(paths(8), attempt, {
        timeoutFor: () => 1000,
        onTimeout,
      });

      expect(result).toEqual({ overCap: [], unstaged: ['p2'] });
      // p0-7 fails; p0-3 fails; p0-1 ok; p2-3 fails; p2 fails; p3 ok; p4-7 ok.
      expect(attempt.mock.calls.map(([batch]) => batch.length)).toEqual([
        8, 4, 2, 2, 1, 1, 4,
      ]);
      expect(onTimeout).toHaveBeenCalledTimes(4);
    },
  );
});
