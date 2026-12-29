import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { commitAll, git, makeTempRepo } from '../test/vcsRepo';
import { stageBatch, type StagingOptions } from './batchStaging';
import { OverCapWarnings } from './OverCapWarnings';

let tempDir: string;
const logger = pino({ level: 'silent' });

const options = (over: Partial<StagingOptions> = {}): StagingOptions => ({
  maxFileBytes: 0,
  warnings: new OverCapWarnings(),
  ...over,
});

/** Write files (creating folders) under the temp repo. */
async function put(files: Record<string, string>): Promise<string[]> {
  const paths: string[] = [];
  for (const [name, content] of Object.entries(files)) {
    const path = join(tempDir, name);
    await mkdir(join(path, '..'), { recursive: true });
    await writeFile(path, content, 'utf8');
    paths.push(path);
  }
  return paths;
}

/** `git diff --cached --name-status`, sorted lines. */
async function stagedStatus(): Promise<string[]> {
  return (
    await git(tempDir, 'diff', '--cached', '--name-status', '--no-renames')
  )
    .split('\n')
    .filter((l) => l.length > 0)
    .sort();
}

beforeEach(async () => {
  tempDir = await makeTempRepo('batch-staging-');
});

afterEach(async () => {
  await rm(tempDir, { recursive: true, force: true });
});

describe('stageBatch', () => {
  it.each([
    ['a .gitignore folder rule', '.gitignore', 'docs/\n'],
    ['a hand-written .git/info/exclude rule', '.git/info/exclude', '/docs\n'],
  ])(
    'stages tracked files under %s and drops new ones there (#279, D174)',
    {
      meta: {
        harm: 'data-loss',
        catches: 'A tracked file in an ignored folder is no longer committed.',
      },
    },
    async (_label, ruleFile, rule) => {
      const [a, b] = await put({ 'docs/a.md': '1', 'docs/sub/b.md': '1' });
      await commitAll(tempDir, 'seed');
      await writeFile(join(tempDir, ruleFile), rule, 'utf8');
      if (ruleFile === '.gitignore') await commitAll(tempDir, 'rule');
      await writeFile(a, '2', 'utf8');
      await writeFile(b, '2', 'utf8');
      const [fresh] = await put({ 'docs/new.md': 'n' });

      await stageBatch([a, b, fresh], tempDir, logger, options());

      expect(await stagedStatus()).toEqual([
        'M\tdocs/a.md',
        'M\tdocs/sub/b.md',
      ]);
    },
  );
});
