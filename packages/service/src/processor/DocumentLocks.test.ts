import pino from 'pino';
import { describe, expect, it } from 'vitest';

import { DocumentLocks } from './DocumentLocks';

const logger = pino({ level: 'silent' });

describe('DocumentLocks', () => {
  it(
    'runAll takes keys in sorted order, so crossing moves do not deadlock',
    {
      meta: {
        harm: 'outage',
        catches: 'Two files that swap names wait for each other for ever.',
      },
    },
    async () => {
      const locks = new DocumentLocks(logger);
      const order: string[] = [];
      const ab = locks.runAll(['b', 'a'], 'move', () => {
        order.push('b->a');
        return Promise.resolve();
      });
      const ba = locks.runAll(['a', 'b'], 'move', () => {
        order.push('a->b');
        return Promise.resolve();
      });
      await Promise.all([ab, ba]);
      expect(order).toEqual(['b->a', 'a->b']);
      expect(locks.size).toBe(0);
    },
  );
});
