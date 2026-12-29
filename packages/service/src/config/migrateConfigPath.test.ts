import { existsSync, readFileSync } from 'node:fs';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { migrateConfigPath } from './migrateConfigPath';

const SAMPLE_CONFIG = JSON.stringify({ watch: { paths: ['**/*.md'] } });

describe('migrateConfigPath', () => {
  it(
    'migrates old path to new path when only old exists',
    {
      meta: {
        harm: 'broken-upgrade',
        catches:
          'After an update the config at its old place is no longer found.',
      },
    },
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'jw-migrate-'));
      await writeFile(
        join(dir, 'jeeves-watcher.config.json'),
        SAMPLE_CONFIG,
        'utf8',
      );

      const result = migrateConfigPath(dir);

      expect(result.migrated).toBe(true);
      expect(result.configPath).toBe(
        join(dir, 'jeeves-watcher', 'config.json'),
      );
      expect(result.warning).toBeUndefined();

      // Old file should no longer exist
      expect(existsSync(join(dir, 'jeeves-watcher.config.json'))).toBe(false);

      // New file should contain the same content
      const content = readFileSync(result.configPath, 'utf8');
      expect(content).toBe(SAMPLE_CONFIG);
    },
  );

  it(
    'prefers new path and warns when both exist',
    {
      meta: {
        harm: 'data-loss',
        catches: 'The old config replaces the current one.',
      },
    },
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'jw-migrate-'));

      // Create old file
      await writeFile(
        join(dir, 'jeeves-watcher.config.json'),
        '{"old":true}',
        'utf8',
      );

      // Create new file
      const newDir = join(dir, 'jeeves-watcher');
      await mkdir(newDir, { recursive: true });
      await writeFile(join(newDir, 'config.json'), SAMPLE_CONFIG, 'utf8');

      const result = migrateConfigPath(dir);

      expect(result.migrated).toBe(false);
      expect(result.configPath).toBe(join(newDir, 'config.json'));
      expect(readFileSync(result.configPath, 'utf8')).toBe(SAMPLE_CONFIG);
      expect(result.warning).toContain('legacy');
    },
  );
});
