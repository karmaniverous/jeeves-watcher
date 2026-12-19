/**
 * @module app/configWatchWiring
 * Decides whether to watch the config file (`configWatch.enabled` and a known config path) and starts a ConfigWatcher with the configured debounce, running reloads one at a time. Starts a filesystem watcher.
 */

import { CONFIG_WATCH_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import type { JeevesWatcherConfig } from '../config/types';
import { ConfigWatcher } from './configWatcher';

/**
 * Run `fn` one call at a time: a call made while one runs waits for it,
 * and calls made meanwhile run once after it (each reload reads the file
 * afresh, so one later run covers them all).
 *
 * @param fn - The reload.
 * @returns The serialized reload.
 */
export function oneAtATime(fn: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | undefined;
  let again = false;
  const takeAgain = (): boolean => {
    const value = again;
    again = false;
    return value;
  };
  const run = async (): Promise<void> => {
    do {
      await fn().catch(() => undefined);
    } while (takeAgain());
    running = undefined;
  };
  return () => {
    if (running) {
      again = true;
      return running;
    }
    running = run();
    return running;
  };
}

/**
 * Start watching the config file when enabled. Reloads run one at a time
 * ({@link oneAtATime}): a reload's embedding check can take seconds.
 *
 * @param config - The current config (`configWatch`).
 * @param configPath - The config file path, if known.
 * @param logger - Logger.
 * @param onChange - Called (debounced) when the config file changes.
 * @returns The started watcher, or `undefined` when disabled or no path is known.
 */
export function startConfigWatch(
  config: JeevesWatcherConfig,
  configPath: string | undefined,
  logger: pino.Logger,
  onChange: () => Promise<void>,
): ConfigWatcher | undefined {
  const enabled = config.configWatch?.enabled ?? CONFIG_WATCH_DEFAULTS.enabled;
  if (!configPath) {
    logger.debug('Config watch enabled, but no config path was provided');
    return undefined;
  }
  if (!enabled) return undefined;

  const watcher = new ConfigWatcher({
    configPath,
    enabled,
    debounceMs:
      config.configWatch?.debounceMs ?? CONFIG_WATCH_DEFAULTS.debounceMs,
    logger,
    onChange: oneAtATime(onChange),
  });
  watcher.start();
  return watcher;
}
