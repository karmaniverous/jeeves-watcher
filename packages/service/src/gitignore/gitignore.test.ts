import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GitignoreFilter } from './index';

describe('GitignoreFilter', () => {
  let testDir: string;

  beforeEach(() => {
    testDir = join(tmpdir(), `gitignore-test-${String(Date.now())}`);
    mkdirSync(testDir, { recursive: true });
  });

  afterEach(() => {
    if (existsSync(testDir)) {
      rmSync(testDir, { recursive: true, force: true });
    }
  });

  function makeRepo(dir: string): void {
    mkdirSync(join(dir, '.git'), { recursive: true });
  }

  function writeGitignore(dir: string, content: string): void {
    writeFileSync(join(dir, '.gitignore'), content, 'utf8');
  }

  describe('nested gitignore scoping', () => {
    it(
      'should apply nested gitignore only to its subtree',
      {
        meta: {
          harm: 'silent-failure',
          catches:
            'A .gitignore in one folder keeps files elsewhere out of the index.',
        },
      },
      () => {
        makeRepo(testDir);
        writeGitignore(testDir, '*.log\n');

        const subDir = join(testDir, 'packages', 'sub');
        mkdirSync(subDir, { recursive: true });
        writeGitignore(subDir, '*.tmp\n');

        const filter = new GitignoreFilter([testDir]);

        // Root gitignore applies everywhere
        expect(filter.isIgnored(join(testDir, 'error.log'))).toBe(true);
        expect(filter.isIgnored(join(subDir, 'error.log'))).toBe(true);

        // Nested gitignore only applies in subtree
        expect(filter.isIgnored(join(subDir, 'cache.tmp'))).toBe(true);
        expect(filter.isIgnored(join(testDir, 'cache.tmp'))).toBe(false);
      },
    );
  });
});
