import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { beforeEach, describe, expect, it } from 'vitest';

import { ensureGitignore } from './vcsBootstrap';

// ─── ensureGitignore ───

describe('ensureGitignore', () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'vcs-gitignore-'));
  });

  it(
    'appends missing entries to existing .gitignore',
    {
      meta: {
        harm: 'data-loss',
        catches: 'The start replaces the .gitignore of a repository.',
      },
    },
    async () => {
      await writeFile(
        join(tempDir, '.gitignore'),
        '.git/\ncustom-entry\n',
        'utf8',
      );
      await ensureGitignore(tempDir);
      const content = await readFile(join(tempDir, '.gitignore'), 'utf8');
      expect(content).toContain('.git/');
      expect(content).toContain('custom-entry');
      expect(content).toContain('node_modules/');
      expect(content).toContain('.jeeves-watcher/');
      expect(content).toContain('.jeeves-metadata/');
      // Should not duplicate .git/
      const gitEntries = content
        .split('\n')
        .filter((l) => l.trim() === '.git/');
      expect(gitEntries).toHaveLength(1);
    },
  );
});
