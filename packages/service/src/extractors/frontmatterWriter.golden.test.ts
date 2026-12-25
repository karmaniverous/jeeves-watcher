/**
 * @module extractors/frontmatterWriter.golden.test
 * Golden comparison for #287 (spec Design 9, D216): js-yaml 5.6's `dump(obj, { skipInvalid: true })` (the writer before 0.24.0, as installed since 2026-12-09) against {@link stringifyFrontmatter}, byte for byte, on the home host's rendered front matter (scrubbed) and on the parser's synthetic edge values.
 */

import { readFileSync } from 'node:fs';

import { dump, load } from 'js-yaml';
import { describe, expect, it } from 'vitest';

import { outcome, readGolden } from './__fixtures__/frontmatterGolden';
import { stringifyFrontmatter } from './frontmatterWriter';

/** One sampled document's front matter. */
interface HostSample {
  /** The render rule whose output it is. */
  rule: string;
  /** The object renderDoc wrote; `{ "$date": iso }` stands for a Date. */
  frontmatter: Record<string, unknown>;
  /** What production's js-yaml wrote, trimmed as renderDoc trims it. */
  rendered: string;
}

/** Restore the Dates the sample stores as `{ "$date": iso }`. */
function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive);
  if (value === null || typeof value !== 'object') return value;
  const entries = Object.entries(value);
  if (entries.length === 1 && entries[0][0] === '$date')
    return new Date(String(entries[0][1]));
  return Object.fromEntries(entries.map(([k, v]) => [k, revive(v)]));
}

const hostSamples = (
  JSON.parse(
    readFileSync(
      new URL('./__fixtures__/frontmatter-render-sample.json', import.meta.url),
      'utf8',
    ),
  ) as HostSample[]
).map((sample) => ({
  ...sample,
  frontmatter: revive(sample.frontmatter) as Record<string, unknown>,
}));

/** The parser sample's blocks that load to a mapping, as front matter. */
const syntheticSamples = readGolden()
  .filter((block) => block.expect === 'same')
  .map((block) => [block.id, load(block.lines.join('\n'))] as const)
  .filter(
    (row): row is readonly [string, Record<string, unknown>] =>
      row[1] !== null && typeof row[1] === 'object' && !Array.isArray(row[1]),
  );

/** The render rules of the home host the sample covers. */
const SAMPLED_RULES = [
  'calendar-event',
  'email-thread-message',
  'jira-comment',
  'jira-issue',
  'jira-sprint',
  'linkedin-thread',
  'slack-message',
];

describe('front-matter writer golden sample (js-yaml dump vs yaml)', () => {
  it('writes every host sample byte-identical to js-yaml, one per render rule at least', () => {
    expect(new Set(hostSamples.map(({ rule }) => rule))).toEqual(
      new Set(SAMPLED_RULES),
    );
    for (const [i, { rule, frontmatter, rendered }] of hostSamples.entries()) {
      const name = `${rule} #${String(i)}`;
      const before = dump(frontmatter, { skipInvalid: true });
      expect
        .soft({ name, jsYaml: before.trim() })
        .toEqual({ name, jsYaml: rendered });
      const written = outcome(() => stringifyFrontmatter(frontmatter));
      expect
        .soft({ name, written })
        .toEqual({ name, written: { ok: true, value: before } });
    }
  });

  it('writes every edge value of the parser sample byte-identical to js-yaml', () => {
    expect(syntheticSamples.length).toBeGreaterThanOrEqual(80);
    for (const [id, frontmatter] of syntheticSamples) {
      const value = dump(frontmatter, { skipInvalid: true });
      const written = outcome(() => stringifyFrontmatter(frontmatter));
      expect
        .soft({ id, written })
        .toEqual({ id, written: { ok: true, value } });
    }
  });
});
