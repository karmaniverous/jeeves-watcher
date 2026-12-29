/**
 * @module test/reloadHarness
 * Config and dependency stubs for the config-reload tests: a minimal config with watch overrides, a silent logger, a processor whose `updateRules` is a spy and factories that load the given config. No I/O.
 */

import pino from 'pino';
import { vi } from 'vitest';

import type { JeevesWatcherFactories } from '../app/factories';
import type { JeevesWatcherConfig } from '../config/types';
import type { WatcherProcessor } from '../processor';
import { stub } from './stub';

/**
 * A minimal config with `watch` overrides.
 *
 * @param overrides - Watch keys.
 * @returns The config.
 */
export function makeConfig(
  overrides: Partial<JeevesWatcherConfig['watch']> = {},
): JeevesWatcherConfig {
  return stub<JeevesWatcherConfig>({
    watch: stub({ paths: ['**/*.md'], respectGitignore: false, ...overrides }),
    embedding: { provider: 'mock', model: 'test' },
    vectorStore: { url: 'http://localhost', collectionName: 'test' },
    inferenceRules: [],
  });
}

/**
 * Logger, processor and factories for a reload that loads `loadedConfig`.
 *
 * @param loadedConfig - What `loadConfig` resolves.
 * @param overrides - A `createFileSystemWatcher` stub.
 * @returns The stubs.
 */
export function makeDeps(
  loadedConfig: JeevesWatcherConfig,
  overrides: Partial<{
    createFileSystemWatcher: ReturnType<typeof vi.fn>;
  }> = {},
) {
  const logger = pino({ level: 'silent' });
  const processor = stub<WatcherProcessor>({
    updateRules: vi.fn(),
  });

  const factories = stub<JeevesWatcherFactories>({
    loadConfig: vi.fn().mockResolvedValue(loadedConfig),
    compileRules: vi.fn().mockReturnValue([]),
    createFileSystemWatcher: stub(
      overrides.createFileSystemWatcher ??
        vi.fn().mockReturnValue({ start: vi.fn(), stop: vi.fn() }),
    ),
  });

  return { logger, processor, factories };
}
