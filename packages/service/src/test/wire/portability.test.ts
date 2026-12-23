/**
 * @module test/wire/portability
 * Keeps the recording harness loadable in a 0.20.0 checkout, where `scripts/capture-wire-0.20.0.ts` runs it: every module and package `wireRecord.record.ts` loads from outside this folder must exist at tag `service/0.20.0`. Reads the harness's source files; no git (CI has no tags).
 */

import { readFileSync } from 'node:fs';
import { posix } from 'node:path';

import { describe, expect, it } from 'vitest';

/** Every service module and package the harness may load, each present at `service/0.20.0`. */
const AT_BASELINE = [
  'api/ReindexTracker',
  'api/index',
  'descriptor',
  'embedding/rateLimitError',
  'node:crypto',
  'node:fs',
  'node:fs/promises',
  'node:os',
  'node:path',
  'pino',
  'processor/issueRecording',
  'rules/virtualRules',
  'test/git',
  'test/vcsHandlers',
  'util/normalizeSlashes',
  'vitest',
];

/** Directories imported by name, and the module that loads. */
const INDEXES: Record<string, string> = { api: 'api/index' };

/** The file the capture script puts in another's place. */
const STAND_INS: Record<string, string> = {
  'test/wire/afterBaseline': 'test/wire/afterBaseline.standIn',
};

const HARNESS = 'test/wire/';
/** A static import or re-export that isn't type-only, or a dynamic import. */
const RUNTIME_IMPORT =
  /(?:^(?:import|export)\s(?!type\s)(?:[^;']*?\sfrom\s)?|\bimport\(\s*)'([^']+)'/gm;

/** What a harness module loads at run time: modules from `src/`, and packages by name. */
const loadedBy = (module: string): string[] => {
  const file = `${STAND_INS[module] ?? module}.ts`;
  const source = readFileSync(
    new URL(`../../${file}`, import.meta.url),
    'utf8',
  );
  return [...source.matchAll(RUNTIME_IMPORT)].map(([, specifier]) => {
    if (!specifier.startsWith('.')) return specifier;
    const path = posix.join(posix.dirname(module), specifier);
    return INDEXES[path] ?? path;
  });
};

/** Every module and package outside the harness that loading `entry` loads directly. */
const outside = (entry: string): string[] => {
  const seen = new Set([entry]);
  for (const module of seen)
    if (module.startsWith(HARNESS))
      loadedBy(module).forEach((m) => seen.add(m));
  return [...seen].filter((module) => !module.startsWith(HARNESS)).sort();
};

describe('the recording harness', () => {
  it('loads only modules and packages that 0.20.0 has', () => {
    expect(outside('test/wire/wireRecord.record')).toEqual(
      [...AT_BASELINE].sort(),
    );
  });
});
