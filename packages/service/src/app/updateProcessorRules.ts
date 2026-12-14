/**
 * @module app/updateProcessorRules
 * Gives the processor the full rule set: the config's rules plus every registered virtual rule, with a template engine built over both (#229). Used by a config reload and by a rule registration; when calls overlap, the newest call that builds wins and an older one never replaces it.
 */

import type { InferenceRule, JeevesWatcherConfig } from '../config/types';
import type { WatcherProcessor } from '../processor';
import { compileRules as defaultCompileRules } from '../rules';
import type { VirtualRuleStore } from '../rules/virtualRules';
import { buildTemplateEngineAndCustomMapLib } from './initialization';

/** The processor as {@link updateProcessorRules} needs it. */
type RulesProcessor = Pick<WatcherProcessor, 'updateRules'>;

/** Dependencies for {@link updateProcessorRules}. */
export interface UpdateProcessorRulesDeps {
  /** The live config. */
  config: JeevesWatcherConfig;
  /** Config directory (template helpers resolve against it). */
  configDir: string;
  /** The processor to update. */
  processor: RulesProcessor;
  /** Registered virtual rules, if any. */
  virtualRuleStore?: Pick<VirtualRuleStore, 'getAll' | 'getCompiled'>;
  /** Rule compiler (defaults to the rules module's). */
  compileRules?: typeof defaultCompileRules;
  /**
   * When given, a failed build over config and virtual rules is retried over
   * the config rules alone (a bad virtual rule must not block a reload), and
   * this is called with the first error.
   */
  onVirtualRulesFailed?: (error: unknown) => void;
}

/**
 * The newest call that has updated each processor. A call applies only if
 * it is newer, so an older build that ends after a newer one has applied is
 * dropped, while a newer call that fails leaves older ones to apply.
 */
const lastApplied = new WeakMap<RulesProcessor, number>();
let calls = 0;

/** Whether a newer call has already updated the processor. */
const superseded = (processor: RulesProcessor, call: number) =>
  (lastApplied.get(processor) ?? 0) > call;

/**
 * Build the template engine over `rules` and hand the compiled rules to the
 * processor, unless a newer call has updated it meanwhile.
 *
 * @returns Whether the processor was updated.
 */
async function apply(
  deps: UpdateProcessorRulesDeps,
  call: number,
  rules: InferenceRule[],
  compiled: Parameters<RulesProcessor['updateRules']>[0],
): Promise<boolean> {
  const { templateEngine, customMapLib } =
    await buildTemplateEngineAndCustomMapLib(
      { ...deps.config, inferenceRules: rules },
      deps.configDir,
    );
  if (superseded(deps.processor, call)) return false;
  lastApplied.set(deps.processor, call);
  deps.processor.updateRules(compiled, templateEngine, customMapLib);
  return true;
}

/**
 * Compile the config's rules, add the virtual rules, rebuild the template
 * engine over both and hand all of it to the processor. Rejects, leaving the
 * processor as it was, when the engine cannot be built (and, with
 * `onVirtualRulesFailed`, cannot be built over the config rules either).
 *
 * @param deps - Config, config directory, processor and virtual rules.
 * @returns The number of compiled rules the processor now holds, or
 *   `undefined` when a newer call had already updated the processor
 *   (nothing applied).
 */
export async function updateProcessorRules(
  deps: UpdateProcessorRulesDeps,
): Promise<number | undefined> {
  const call = ++calls;
  const compileRules = deps.compileRules ?? defaultCompileRules;
  const configRules = deps.config.inferenceRules ?? [];
  const configCompiled = compileRules(configRules);
  const virtualRules = Object.values(
    deps.virtualRuleStore?.getAll() ?? {},
  ).flat();
  const compiled = [
    ...configCompiled,
    ...(deps.virtualRuleStore?.getCompiled() ?? []),
  ];
  let held = compiled;
  let applied: boolean;
  try {
    applied = await apply(
      deps,
      call,
      [...configRules, ...virtualRules],
      compiled,
    );
  } catch (error) {
    if (!deps.onVirtualRulesFailed || virtualRules.length === 0) throw error;
    if (superseded(deps.processor, call)) return undefined;
    deps.onVirtualRulesFailed(error);
    held = configCompiled;
    applied = await apply(deps, call, configRules, configCompiled);
  }
  return applied ? held.length : undefined;
}
