/**
 * @module api/catalog/previewTestPaths
 * The `config/validate` test-path preview (#330): each path is read as indexing reads it and the candidate's rules are applied with indexing's rule options, confined so a caller's rules cannot read files the running config does not already read: test paths and `fetchSiblings` only inside the running watch scope, and a rule's `.json` map file only when a running rule already uses it. I/O: stats and reads files.
 */

import { type Stats, statSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';

import { extractWatchPathStrings } from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import { createProcessorConfig } from '../../app/initialization';
import type { JeevesWatcherConfig } from '../../config/types';
import { readFileAttributes } from '../../processor/buildMetadata';
import { resolveProcessingLimits } from '../../processor/processingLimits';
import { fileRuleOptions } from '../../processor/resolvers/ruleOptions';
import type { CompiledRule } from '../../rules';
import { applyRules, type ApplyRulesOptions } from '../../rules/apply';
import { compileRules } from '../../rules/compile';
import { isPathWatched } from '../../util/isPathWatched';

/** A test result for a single path. */
export interface TestResult {
  path: string;
  matchedRules: string[];
  metadata: Record<string, unknown>;
  error?: string;
}

/** What a preview runs against besides the candidate. */
export interface PreviewDeps {
  /** The running config: its watch scope, ceiling and map files bound the preview. */
  running: JeevesWatcherConfig;
  /** Directory relative paths in the config resolve against. */
  configDir: string;
  /** Logger for rule warnings. */
  logger: pino.Logger;
}

type Rules = NonNullable<JeevesWatcherConfig['inferenceRules']>;

/** The `.json` map files the running config's rules read, resolved. */
function runningMapFiles(running: JeevesWatcherConfig, configDir: string) {
  return new Set(
    (running.inferenceRules ?? [])
      .map((rule) => rule.map)
      .filter((map): map is string => typeof map === 'string')
      .filter((map) => map.endsWith('.json'))
      .map((map) => resolve(configDir, map)),
  );
}

/**
 * The candidate's rules with any `.json` map file the running rules do not
 * already read taken out (and a warning logged), so a caller's rule cannot
 * return an arbitrary JSON file as its metadata.
 */
function confineMapFiles(rules: Rules, deps: PreviewDeps): Rules {
  const allowed = runningMapFiles(deps.running, deps.configDir);
  return rules.map((rule) => {
    const { map } = rule;
    if (
      typeof map !== 'string' ||
      !map.endsWith('.json') ||
      allowed.has(resolve(deps.configDir, map))
    )
      return rule;
    deps.logger.warn(
      `Preview: rule "${rule.name}" map file "${map}" is not used by the running config; its map is skipped.`,
    );
    return { ...rule, map: undefined };
  });
}

/** Whether a path is a regular file no larger than the ceiling. */
function fitsCeiling(path: string, maxFileBytes: number): boolean {
  try {
    const stats = statSync(path);
    return stats.isFile() && stats.size <= maxFileBytes;
  } catch {
    return false;
  }
}

/** The candidate config's settings a test path is previewed under. */
interface PreviewContext {
  /** The candidate's compiled rules. */
  compiled: CompiledRule[];
  /** The options indexing passes to `applyRules` (maps, schemas, logger). */
  ruleOptions: ApplyRulesOptions;
  /** The candidate's file-size ceiling. */
  maxFileBytes: number;
  /** Whether the running config watches a path. */
  isWatched: (path: string) => boolean;
}

/**
 * Preview one test path: read it as indexing does, then apply the
 * candidate's rules. A path outside the running watch scope is not read, as
 * `POST /render` refuses it.
 *
 * @param testPath - The file.
 * @param ctx - The candidate's rules, options, ceiling and watch scope.
 * @returns The path's matched rules and metadata, or why it was not read.
 */
async function previewPath(
  testPath: string,
  ctx: PreviewContext,
): Promise<TestResult> {
  const failed = (error: string): TestResult => ({
    path: testPath,
    matchedRules: [],
    metadata: {},
    error,
  });
  if (!ctx.isWatched(testPath)) return failed('Path not watched');
  let stats: Stats;
  try {
    stats = await stat(testPath);
  } catch {
    return failed('File not found');
  }
  if (stats.size > ctx.maxFileBytes) return failed('File too large');
  let attributes: Awaited<ReturnType<typeof readFileAttributes>>['attributes'];
  try {
    ({ attributes } = await readFileAttributes(testPath, stats));
  } catch {
    return failed('Extraction failed');
  }
  const result = await applyRules(ctx.compiled, attributes, ctx.ruleOptions);
  return {
    path: testPath,
    matchedRules: result.matchedRules,
    metadata: result.metadata,
  };
}

/**
 * Preview test paths under a candidate config.
 *
 * @param testPaths - The files.
 * @param candidate - The parsed candidate config (rules, maps, schemas, ceiling).
 * @param deps - The running config, config directory and logger.
 * @returns One result per path, in order.
 */
export async function previewTestPaths(
  testPaths: string[],
  candidate: JeevesWatcherConfig,
  deps: PreviewDeps,
): Promise<TestResult[]> {
  // The running scope, as POST /render checks: the request sets the
  // candidate's, so it cannot be the boundary.
  const { watch } = deps.running;
  const watchPaths = extractWatchPathStrings(watch.paths);
  const isWatched = (path: string): boolean =>
    isPathWatched(path, watchPaths, watch.ignored);
  const { maxFileBytes } = resolveProcessingLimits(candidate);
  // Siblings are bounded by the lower of the two ceilings: the request
  // sets the candidate's.
  const siblingBytes = Math.min(
    maxFileBytes,
    resolveProcessingLimits(deps.running).maxFileBytes,
  );
  // Indexing's options under the candidate, less custom map functions and
  // the template engine, which validation does not load.
  const options = fileRuleOptions({
    config: createProcessorConfig(candidate, deps.configDir, undefined),
    logger: deps.logger,
  });
  const ctx: PreviewContext = {
    compiled: compileRules(
      confineMapFiles(candidate.inferenceRules ?? [], deps),
    ),
    ruleOptions: {
      ...options,
      // The candidate's rules choose fetchSiblings' path, so it too reads
      // only watched regular files within the ceiling.
      extractText: (path) =>
        isWatched(path) && fitsCeiling(path, siblingBytes)
          ? options.extractText?.(path)
          : undefined,
    },
    maxFileBytes,
    isWatched,
  };
  const results: TestResult[] = [];
  for (const testPath of testPaths)
    results.push(await previewPath(testPath, ctx));
  return results;
}
