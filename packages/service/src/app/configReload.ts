/**
 * @module app/configReload
 * Config-reload orchestration extracted from JeevesWatcher to follow SRP.
 */

import { readFile } from 'node:fs/promises';

import type { ReindexScope } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import {
  checkFacetConfig,
  type FacetConfigCheckDeps,
} from '../api/catalog/facetWarnings';
import {
  executeReindex,
  reindexDepsFrom,
  type ReindexDepsSource,
} from '../api/executeReindex';
import type { JeevesWatcherConfig } from '../config/types';
import type { GitignoreFilter } from '../gitignore';
import type { IssuesManager } from '../issues';
import type { WatcherProcessor } from '../processor';
import type { EventQueue } from '../queue';
import type { VirtualRuleStore } from '../rules/virtualRules';
import { normalizeError } from '../util/normalizeError';
import type { ValuesManager } from '../values';
import type { FileSystemWatcher } from '../watcher';
import { exitingRestarter } from '../watcher/changeSource/restart';
import {
  applyEmbeddingLimits,
  type EmbeddingLimitTargets,
  withLiveKeys,
} from './embeddingLimits';
import { checkEmbeddingReload } from './embeddingReload';
import type { JeevesWatcherFactories } from './factories';
import { getConfigDir } from './initialization';
import { updateProcessorRules } from './updateProcessorRules';
import {
  rebuildWatcher,
  watchConfigChanged,
  type WatcherWiring,
} from './watcherFactory';

/** Mutable state held by JeevesWatcher that reload needs to read/write. */
interface ReloadableState {
  config: JeevesWatcherConfig;
  watcher?: FileSystemWatcher;
  gitignoreFilter?: GitignoreFilter;
}

/** Immutable dependencies needed by the reload function. */
interface ReloadDeps {
  /** The app's watcher wiring, passed whole to a rebuilt watcher. */
  wiring: WatcherWiring;
  /**
   * Publish the loaded config to the app before the watcher is rebuilt or
   * its reconcile schedule refreshed, so the wiring's getters
   * (`getReconcileIntervalMs`) read the new values.
   */
  onConfigLoaded?: (config: JeevesWatcherConfig) => void;
  configPath: string;
  factories: JeevesWatcherFactories;
  queue: EventQueue;
  processor: WatcherProcessor;
  logger: pino.Logger;
  runtimeOptions: {
    maxRetries?: number;
    maxBackoffMs?: number;
    onFatalError?: (error: unknown) => void;
  };
  valuesManager?: ValuesManager;
  issuesManager?: IssuesManager;
  /** Reads the payload indexes for the facet field check (D206 (4)). */
  facetStore?: FacetConfigCheckDeps['facetStore'];
  /** Registered virtual rules, kept across the reload (#229). */
  virtualRuleStore?: VirtualRuleStore;
  /** Where the embedding's live limits go (D223). */
  embeddingLimits?: EmbeddingLimitTargets;
}

/**
 * Run the config-triggered reindex (`configWatch.reindex`): file-only, like
 * every config-triggered reindex (Decision 16.11).
 *
 * @param deps - Live config, processor, logger and stores.
 * @param scope - The scope.
 */
export async function runConfigReindex(
  deps: ReindexDepsSource,
  scope: ReindexScope,
): Promise<void> {
  deps.logger.info({ scope }, `Config watch triggering ${scope} reindex`);
  await executeReindex(reindexDepsFrom(deps), { scope });
}

/** The config file's text, or undefined when it cannot be read. */
async function configText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return undefined;
  }
}

/**
 * Reload config, update rules/templates, optionally rebuild watcher, and trigger reindex.
 * Mutates `state.config`, `state.watcher`, and `state.gitignoreFilter` in place.
 */
export async function reloadConfig(
  state: ReloadableState,
  deps: ReloadDeps,
): Promise<void> {
  const { logger, processor, configPath } = deps;

  logger.info({ configPath }, 'Config change detected, reloading...');

  try {
    const oldConfig = state.config;
    const loadedText = await configText(configPath);
    let newConfig = await deps.factories.loadConfig(configPath, {
      onWarning: (warning) => {
        logger.warn({ path: warning.path }, warning.message);
      },
    });

    // A changed embedding or vectorStore section restarts the process or is
    // refused, before anything is rebuilt (0.24.0 Design 10).
    const embedding = await checkEmbeddingReload(
      oldConfig,
      newConfig,
      deps.factories,
      logger,
    );
    // The check can take seconds (a probe embedding, Qdrant reads): a file
    // edited again meanwhile is decided by the reload that edit triggers.
    if (
      embedding.action !== 'none' &&
      (await configText(configPath)) !== loadedText
    ) {
      logger.info(
        { configPath },
        'Config changed again during the embedding check; the newer change decides',
      );
      return;
    }
    if (embedding.action === 'restart') {
      (deps.wiring.restarter ?? exitingRestarter(logger)).restart({
        cause: 'embedding-config-changed',
        ...embedding.deferred,
      });
      return;
    }
    if (embedding.action === 'refuse') {
      logger.error(
        { configPath },
        `Config reload: the embedding or vectorStore change is refused and the service keeps its current embedding and collection; the rest of the reload applies. The next start would refuse the same config. ${embedding.reason}`,
      );
      // The live keys (alertUrl, the limits) still apply.
      newConfig = {
        ...newConfig,
        embedding: withLiveKeys(oldConfig.embedding, newConfig.embedding),
        vectorStore: oldConfig.vectorStore,
      };
    }
    state.config = newConfig;
    if (deps.embeddingLimits) {
      applyEmbeddingLimits(
        oldConfig.embedding,
        newConfig.embedding,
        deps.embeddingLimits,
        logger,
      );
    }
    deps.onConfigLoaded?.(newConfig);

    // Config rules plus the registered virtual rules (#229).
    const reloadConfigDir = getConfigDir(configPath);
    const rules = await updateProcessorRules({
      config: newConfig,
      configDir: reloadConfigDir,
      processor,
      virtualRuleStore: deps.virtualRuleStore,
      compileRules: deps.factories.compileRules,
      onVirtualRulesFailed: (err) => {
        logger.warn(
          { err: normalizeError(err) },
          'Config reload: the rule set with virtual rules failed to build; applying the config rules alone until the virtual rules change',
        );
      },
    });

    logger.info(
      { configPath, rules },
      rules === undefined
        ? 'Config reloaded; a newer rules update had already set the processor rules'
        : 'Config reloaded',
    );

    // Facet config warnings of the reloaded rules (D206 (3), (4), D209 part 2).
    await checkFacetConfig({
      config: newConfig,
      configDir: reloadConfigDir,
      facetStore: deps.facetStore,
      logger,
    });

    const reindexScope = newConfig.configWatch?.reindex ?? 'issues';

    // Rebuild filesystem watcher if watch config changed
    if (watchConfigChanged(oldConfig, newConfig)) {
      logger.info('Watch config changed, rebuilding filesystem watcher...');
      const newState = await rebuildWatcher(
        newConfig,
        deps.factories,
        deps.queue,
        processor,
        logger,
        deps.runtimeOptions,
        { watcher: state.watcher!, gitignoreFilter: state.gitignoreFilter },
        deps.wiring,
        reindexScope,
      );
      if (newState.restarting) {
        // D196: the process exits for a restart; the restarted process
        // runs the reindex with the new config.
        logger.info(
          { scope: reindexScope },
          'Config watch reindex deferred to the restart',
        );
        return;
      }
      state.watcher = newState.watcher;
      state.gitignoreFilter = newState.gitignoreFilter;
    } else {
      // watch.reconcileIntervalMs takes effect without a rebuild (D111);
      // the schedule restarts only when the effective interval changed.
      state.watcher?.refreshReconcileSchedule();
    }

    await runConfigReindex(
      {
        getConfig: () => newConfig,
        processor,
        logger,
        valuesManager: deps.valuesManager,
        issuesManager: deps.issuesManager,
        gitignoreFilter: state.gitignoreFilter,
      },
      reindexScope,
    );
  } catch (error) {
    logger.error({ err: normalizeError(error) }, 'Failed to reload config');
  }
}
