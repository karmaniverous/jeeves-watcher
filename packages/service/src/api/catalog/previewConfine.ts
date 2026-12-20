/**
 * @module api/catalog/previewConfine
 * What a `config/validate` preview (#330) lets a caller's config read: a `.json` rule-map file or a file-based global schema only when the running config names the same file, and a `fetchSiblings` file only when it is a regular file within a ceiling. Stats files; reports a warning for each map, or each schema a rule uses, that it drops.
 */

import { statSync } from 'node:fs';
import { resolve } from 'node:path';

import type pino from 'pino';

import type { JeevesWatcherConfig } from '../../config/types';
import type { ConfigWarning } from '../../config/warnings';

/** What a preview runs against besides the candidate. */
export interface PreviewDeps {
  /** The running config: its watch scope, ceiling and files bound the preview. */
  running: JeevesWatcherConfig;
  /** Directory relative paths in the config resolve against. */
  configDir: string;
  /** Logger for rule warnings. */
  logger: pino.Logger;
}

type Rules = NonNullable<JeevesWatcherConfig['inferenceRules']>;
type Schemas = JeevesWatcherConfig['schemas'];

/** The files these config entries name, resolved against the config directory. */
function namedFiles(entries: unknown[], configDir: string): Set<string> {
  return new Set(
    entries
      .filter((entry): entry is string => typeof entry === 'string')
      .map((entry) => resolve(configDir, entry)),
  );
}

/**
 * The candidate's rules with any `.json` map file the running rules do not
 * already read taken out (with a warning), so a caller's rule cannot
 * return an arbitrary JSON file as its metadata.
 */
export function confineMapFiles(
  rules: Rules,
  deps: PreviewDeps,
  warnings: ConfigWarning[],
): Rules {
  const allowed = namedFiles(
    (deps.running.inferenceRules ?? [])
      .map((rule) => rule.map)
      .filter((map) => typeof map === 'string' && map.endsWith('.json')),
    deps.configDir,
  );
  return rules.map((rule) => {
    const { map } = rule;
    if (
      typeof map !== 'string' ||
      !map.endsWith('.json') ||
      allowed.has(resolve(deps.configDir, map))
    )
      return rule;
    warnings.push({
      path: `inferenceRules[${rule.name}].map`,
      message: `Map file "${map}" is not used by the running config, so the preview skips this rule's map.`,
    });
    return { ...rule, map: undefined };
  });
}

/**
 * The candidate's global schemas with any schema file the running config
 * does not already name replaced by an empty schema (with a warning when a rule uses it),
 * so a caller's schema cannot return a file's `set` values as metadata.
 */
export function confineSchemaFiles(
  candidate: Pick<JeevesWatcherConfig, 'schemas' | 'inferenceRules'>,
  deps: PreviewDeps,
  warnings: ConfigWarning[],
): Schemas {
  // Only a schema some rule names is read in indexing, so only its skip
  // makes the preview differ.
  const referenced = new Set(
    (candidate.inferenceRules ?? []).flatMap((rule) => rule.schema ?? []),
  );
  const allowed = namedFiles(
    Object.values(deps.running.schemas ?? {}),
    deps.configDir,
  );
  return Object.fromEntries(
    Object.entries(candidate.schemas ?? {}).map(([name, entry]) => {
      if (
        typeof entry !== 'string' ||
        allowed.has(resolve(deps.configDir, entry))
      )
        return [name, entry];
      if (referenced.has(name))
        warnings.push({
          path: `schemas.${name}`,
          message: `Schema file "${entry}" is not named by the running config, so the preview applies this schema empty.`,
        });
      return [name, { type: 'object', properties: {} }];
    }),
  );
}

/** Whether a path is a regular file no larger than the ceiling. */
export function fitsCeiling(path: string, maxFileBytes: number): boolean {
  try {
    const stats = statSync(path);
    return stats.isFile() && stats.size <= maxFileBytes;
  } catch {
    return false;
  }
}
