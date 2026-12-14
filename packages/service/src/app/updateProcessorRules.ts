/**
 * @module app/updateProcessorRules
 * Gives the processor the full rule set: the config's rules plus every registered virtual rule, with a template engine built from both (#229). Used by a config reload and by a rule registration.
 */

import type { JeevesWatcherConfig } from '../config/types';
import type { WatcherProcessor } from '../processor';
import { compileRules as defaultCompileRules } from '../rules';
import type { VirtualRuleStore } from '../rules/virtualRules';
import { buildTemplateEngineAndCustomMapLib } from './initialization';

/** Dependencies for {@link updateProcessorRules}. */
export interface UpdateProcessorRulesDeps {
  /** The live config. */
  config: JeevesWatcherConfig;
  /** Config directory (template helpers resolve against it). */
  configDir: string;
  /** The processor to update. */
  processor: Pick<WatcherProcessor, 'updateRules'>;
  /** Registered virtual rules, if any. */
  virtualRuleStore?: Pick<VirtualRuleStore, 'getAll' | 'getCompiled'>;
  /** Rule compiler (defaults to the rules module's). */
  compileRules?: typeof defaultCompileRules;
}

/**
 * Compile the config's rules, add the virtual rules, rebuild the template
 * engine over both and hand all of it to the processor. Resolves once the
 * processor holds the new rules; rejects, leaving the processor as it was,
 * when the template engine cannot be built.
 *
 * @param deps - Config, config directory, processor and virtual rules.
 * @returns The number of compiled rules the processor now holds.
 */
export async function updateProcessorRules(
  deps: UpdateProcessorRulesDeps,
): Promise<number> {
  const { config, configDir, processor, virtualRuleStore } = deps;
  const compileRules = deps.compileRules ?? defaultCompileRules;
  const configRules = config.inferenceRules ?? [];
  const virtualRules = Object.values(virtualRuleStore?.getAll() ?? {}).flat();
  const compiled = [
    ...compileRules(configRules),
    ...(virtualRuleStore?.getCompiled() ?? []),
  ];
  const { templateEngine, customMapLib } =
    await buildTemplateEngineAndCustomMapLib(
      { ...config, inferenceRules: [...configRules, ...virtualRules] },
      configDir,
    );
  processor.updateRules(compiled, templateEngine, customMapLib);
  return compiled.length;
}
