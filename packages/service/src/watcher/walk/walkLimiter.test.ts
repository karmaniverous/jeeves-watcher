import { expect, it } from 'vitest';

import { createLimiter } from './walkLimiter';

it(
  'frees the slot of a call that fails',
  {
    meta: {
      harm: 'outage',
      catches:
        'After a few files that cannot be read, no folder is scanned any more.',
    },
  },
  async () => {
    const limit = createLimiter(1);
    const fail = () => limit(() => Promise.reject(new Error('EACCES')));
    await expect(fail()).rejects.toThrow('EACCES');
    await expect(limit(() => Promise.resolve('read'))).resolves.toBe('read');
  },
);
