/**
 * @module app/configWatchWiring
 * Decides whether to watch the config file (`configWatch.enabled` and a known config path) and starts a ConfigWatcher with the configured debounce, running reloads one at a time. Starts a filesystem watcher.
 */

import { CONFIG_WATCH_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import type { JeevesWatcherConfig } from '../config/types';
import { ConfigWatcher } from './configWatcher';

/** A reload run one call at a time, and its cancel. */
export interface SerialReload {
  /** Run the reload, or have it run again once the running one ends. */
  run: () => Promise<void>;
  /** Drop a run waiting for the running one; later calls run nothing. */
  cancel: () => void;
}

/**
 * Run `fn` one call at a time: a call made while one runs waits for it,
 * and calls made meanwhile run once after it (each reload reads the file
 * afresh, so one later run covers them all). Once cancelled (the watcher
 * stops with the app), nothing more runs.
 *
 * @param fn - The reload.
 * @returns The serialized reload and its cancel.
 */
export function oneAtATime(fn: () => Promise<void>): SerialReload {
  let running: Promise<void> | undefined;
  let again = false;
  let cancelled = false;
  const takeAgain = (): boolean => {
    const value = again && !cancelled;
    again = false;
    return value;
  };
  const loop = async (): Promise<void> => {
    do {
      await fn().catch(() => undefined);
    } while (takeAgain());
    running = undefined;
  };
  return {
    run: () => {
      if (running) {
        again = true;
        return running;
      }
      if (cancelled) return Promise.resolve();
      running = loop();
      return running;
    },
    cancel: () => {
      cancelled = true;
    },
  };
}

/**
 * Start watching the config file when enabled. Reloads run one at a time
 * ({@link oneAtATime}): a reload's embedding check can take seconds. Stopping
 * the watcher drops a reload still waiting, so none starts during shutdown.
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

  const reload = oneAtATime(onChange);
  const watcher = new ConfigWatcher({
    configPath,
    enabled,
    debounceMs:
      config.configWatch?.debounceMs ?? CONFIG_WATCH_DEFAULTS.debounceMs,
    logger,
    onChange: reload.run,
    onStop: reload.cancel,
  });
  watcher.start();
  return watcher;
}
