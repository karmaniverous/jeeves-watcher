import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { assertResolvedSecrets } from './assertResolvedSecrets';
import { loadConfig } from './loadConfig';
import type { JeevesWatcherConfig } from './types';

const base = {
  watch: { paths: ['**/*.md'], ignored: [] },
  embedding: { provider: 'mock', model: 'test' },
  vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
};

const asConfig = (extra: Record<string, unknown>) =>
  stub<JeevesWatcherConfig>({ ...base, ...extra });

const ref = (name: string) => '$' + `{${name}}`;

describe('assertResolvedSecrets', () => {
  it(
    'throws naming the path but not the value',
    {
      meta: {
        harm: 'secrets',
        catches:
          'The error about an unset key prints the value of the setting.',
      },
    },
    () => {
      const config = asConfig({ api: { apiKey: `pre-${ref('SECRET_X')}` } });
      expect(() => {
        assertResolvedSecrets(config);
      }).toThrow(/api\.apiKey/);
      expect(() => {
        assertResolvedSecrets(config);
      }).not.toThrow(/pre-/);
      // Not even the referenced variable's name.
      expect(() => {
        assertResolvedSecrets(config);
      }).not.toThrow(/SECRET_X/);
    },
  );
});

describe('loadConfig secret check', () => {
  const envName = 'JW_TEST_SECRET_CHECK_KEY';

  const dirs: string[] = [];

  afterEach(async () => {
    vi.unstubAllEnvs();
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  const writeConfig = async (config: Record<string, unknown>) => {
    const dir = await mkdtemp(join(tmpdir(), 'jw-secret-'));
    dirs.push(dir);
    const cfgPath = join(dir, 'jeeves-watcher.config.json');
    await writeFile(cfgPath, JSON.stringify(config), 'utf8');
    return cfgPath;
  };

  it(
    'fails when api.apiKey references an unset variable',
    {
      meta: {
        harm: 'access',
        catches:
          'An API key whose variable is not set becomes the text of the setting, which anyone can guess.',
      },
    },
    async () => {
      const cfgPath = await writeConfig({
        ...base,
        api: { apiKey: ref(envName) },
      });
      await expect(loadConfig(cfgPath)).rejects.toThrow(/api\.apiKey/);
    },
  );

  it(
    'fails with a clear message when api.apiKey resolves to an empty string',
    {
      meta: {
        harm: 'access',
        catches:
          'An API key whose variable is empty leaves the API open to everyone.',
      },
    },
    async () => {
      vi.stubEnv(envName, '');
      const cfgPath = await writeConfig({
        ...base,
        api: { apiKey: ref(envName) },
      });
      await expect(loadConfig(cfgPath)).rejects.toThrow(
        /api\.apiKey is empty after environment variable substitution/,
      );
    },
  );
});
