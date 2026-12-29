import type * as FsPromises from 'node:fs/promises';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { addExcludeLine, removeExcludeLine } from './excludeFile';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return { ...actual, readFile: vi.fn(actual.readFile) };
});

let root: string;
const file = () => join(root, '.git', 'info', 'exclude');
const read = () => readFile(file(), 'utf8');
const seed = async (text: string) => {
  await mkdir(join(root, '.git', 'info'), { recursive: true });
  await writeFile(file(), text, 'utf8');
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'exclude-file-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

describe('addExcludeLine', () => {
  it(
    'rethrows a read failure other than a missing file',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'An exclude file that cannot be read for a moment is replaced by one with a single line.',
      },
    },
    async () => {
      await seed('/kept.log\n');
      const busy = Object.assign(new Error('busy'), { code: 'EBUSY' });
      vi.mocked(readFile).mockRejectedValueOnce(busy);

      await expect(addExcludeLine(root, '/a.log')).rejects.toBe(busy);
      expect(await read()).toBe('/kept.log\n');
    },
  );
});

describe('removeExcludeLine', () => {
  it(
    'removes every line holding the pattern and keeps the rest (CRLF read)',
    {
      meta: {
        harm: 'data-loss',
        catches: 'Taking back one exclusion removes the others.',
      },
    },
    async () => {
      await seed('# c\r\n/a.log\r\n/a.log.old\r\n/a.log \r\n');

      expect(await removeExcludeLine(root, '/a.log')).toBe(true);
      expect(await read()).toBe('# c\n/a.log.old\n');
    },
  );
});
