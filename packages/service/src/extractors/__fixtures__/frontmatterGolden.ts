/**
 * @module extractors/__fixtures__/frontmatterGolden
 * Reads the synthetic front-matter golden sample (`frontmatter-golden.txt`) and records a call's outcome, shared by the parser's and the writer's golden tests. Reads one fixture file.
 */

import { readFileSync } from 'node:fs';

/** How the two parsers must compare on a block. */
type Expectation = 'same' | 'both-fail' | 'accepted-diff';

export interface GoldenBlock {
  id: string;
  expect: Expectation;
  lines: string[];
}

const EXPECTATIONS = new Set<string>(['same', 'both-fail', 'accepted-diff']);

/** What a call did: its value, or the error it threw. */
type Outcome = { ok: true; value: unknown } | { ok: false; error: string };

/** Run `fn`, so a sample that throws is reported by name, not thrown. */
export function outcome(fn: () => unknown): Outcome {
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    return { ok: false, error: String(error) };
  }
}

/** Read the golden sample: `=== <id> <expect>` starts each block. */
export function readGolden(): GoldenBlock[] {
  const text = readFileSync(
    new URL('./frontmatter-golden.txt', import.meta.url),
    'utf8',
  );
  const blocks: GoldenBlock[] = [];
  // Normalise: a Windows checkout may have converted the file to CRLF.
  for (const line of text.split(/\r?\n/)) {
    const header = /^=== (\S+) (\S+)$/.exec(line);
    if (header) {
      const [, id, expectation] = header;
      if (!EXPECTATIONS.has(expectation)) {
        throw new Error(`unknown expectation "${expectation}" for ${id}`);
      }
      blocks.push({ id, expect: expectation as Expectation, lines: [] });
    } else {
      blocks.at(-1)?.lines.push(line);
    }
  }
  // The file ends with a newline: drop the empty line it leaves.
  const last = blocks.at(-1);
  if (last?.lines.at(-1) === '') last.lines.pop();
  return blocks;
}
