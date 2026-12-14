/**
 * @module api/onRulesChanged
 * Factory for the `onRulesChanged` callback used by virtual rule registration routes.
 *
 * On rule change: give the processor the merged (config + virtual) rules
 * with a rebuilt template engine, then, once it holds them (#228), reindex
 * the virtual rules' match globs.
 */

import { dirname } from 'node:path';

import { updateProcessorRules } from '../app/updateProcessorRules';
import type { VirtualRuleStore } from '../rules/virtualRules';
import {
  executeReindex,
  reindexDepsFrom,
  type ReindexDepsSource,
} from './executeReindex';

/** Dependencies for {@link createOnRulesChanged}. */
type OnRulesChangedDeps = ReindexDepsSource & {
  /** Config file path (template helpers resolve against its directory). */
  configPath: string;
  /** Registered virtual rules. */
  virtualRuleStore: VirtualRuleStore;
};

/**
 * Extract match globs from virtual rules.
 *
 * Walks each rule's `match.properties.file.properties.path.glob` and collects
 * any string values found.
 */
export function extractMatchGlobs(
  rules: Array<{
    match?:
      | {
          properties?: {
            file?: { properties?: { path?: { glob?: string } } };
          };
        }
      | undefined;
  }>,
): string[] {
  const globs: string[] = [];
  for (const rule of rules) {
    const glob = rule.match?.properties?.file?.properties?.path?.glob;
    if (typeof glob === 'string') {
      globs.push(glob);
    }
  }
  return globs;
}

/**
 * Create the `onRulesChanged` callback.
 *
 * @param deps - Dependencies injected from the API server factory.
 * @returns A zero-argument callback suitable for passing to rule registration handlers.
 */
export function createOnRulesChanged(deps: OnRulesChangedDeps): () => void {
  const { getConfig, configPath, processor, logger, virtualRuleStore } = deps;
  let changes = 0;
  /** The newest change whose rules update has resolved. */
  let newestResolved = 0;

  return () => {
    const change = ++changes;
    const config = getConfig();
    const matchGlobs = extractMatchGlobs(
      Object.values(virtualRuleStore.getAll()).flat(),
    );
    void (async () => {
      // The reindex waits for the processor to hold the new rules (#228).
      try {
        await updateProcessorRules({
          config,
          configDir: dirname(configPath),
          processor,
          virtualRuleStore,
        });
      } catch (err: unknown) {
        logger.error(
          { err },
          'onRulesChanged: failed to rebuild template engine; processor rules not updated',
        );
        return;
      }
      // A newer change has resolved and reindexed every virtual glob.
      if (change < newestResolved) return;
      newestResolved = change;
      // Auto-trigger rules reindex scoped to the virtual rule globs (Fix 21)
      if (matchGlobs.length > 0) {
        await executeReindex(reindexDepsFrom(deps), {
          scope: 'rules',
          path: matchGlobs,
        });
      }
    })();
  };
}
