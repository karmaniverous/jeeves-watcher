import { describe, expect, it, vi } from 'vitest';

import { BatchFifo } from './BatchFifo';

describe('BatchFifo', () => {
  it(
    'logs a failing task and keeps going',
    {
      meta: {
        harm: 'outage',
        catches:
          'One failing batch stops the watcher from seeing any more changes.',
      },
    },
    async () => {
      const error = vi.fn();
      const fifo = new BatchFifo({ error } as never);
      const log: string[] = [];
      fifo.push('/r', () => {
        throw new Error('bug');
      });
      fifo.push('/r', () => void log.push('next'));
      await fifo.idle();
      expect(log).toEqual(['next']);
      expect(error).toHaveBeenCalledOnce();
    },
  );
});
