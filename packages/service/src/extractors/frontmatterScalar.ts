/**
 * @module extractors/frontmatterScalar
 * Writes one front-matter string the way js-yaml 5.6's `dump` does (#287, D216): the same choice of plain, quoted or block style and the same folding, so rendered documents do not change. Pure; no I/O.
 *
 * A port of js-yaml's scalar styler and presenter for the cases a block
 * mapping of front matter produces: a value or a key inside a block
 * collection (never a root scalar, never inside a flow collection), with a
 * two-space indent and a line width of 80.
 */

/** js-yaml's line width. */
const LINE_WIDTH = 80;

/** The width js-yaml folds a block scalar at, at this indent. */
const foldWidth = (indent: number): number =>
  Math.max(Math.min(LINE_WIDTH, 40), LINE_WIDTH - indent);

/** The styles a scalar can be written in. */
export type ScalarStyle = 'plain' | 'single' | 'double' | 'literal' | 'folded';

/* The YAML 1.2 productions js-yaml checks a plain or block scalar against. */
const C_PRINTABLE =
  '[\\x09\\x0A\\x0D\\x20-\\x7E\\x85\\xA0-\\uD7FF\\uE000-\\uFFFD\\u{10000}-\\u{10FFFF}]';
const NB_CHAR = `(?:(?![\\n\\r\\uFEFF])${C_PRINTABLE})`;
const NS_CHAR = `(?:(?![ \\t])${NB_CHAR})`;
const C_INDICATOR = '[-?:,\\[\\]{}#&*!|>\'"%@`]';
const PLAIN_FIRST = `(?:(?:(?!${C_INDICATOR})${NS_CHAR})|[?:-](?=${NS_CHAR}))`;
const PLAIN_CHAR = `(?:(?:(?![:#])${NS_CHAR})|:(?=${NS_CHAR}))#*`;
const PLAIN_IN_LINE = `(?:[ \\t]*${PLAIN_CHAR})*`;
/* One line only: a value with a line break is always written in a block or
 * double-quoted style, and a key with one is double-quoted. */
const PLAIN = new RegExp(`^(?:${PLAIN_FIRST}#*${PLAIN_IN_LINE})$`, 'u');
const NB_JSON = '[\\x09\\x20-\\uD7FF\\uE000-\\uFFFF\\u{10000}-\\u{10FFFF}]';
const SINGLE = new RegExp(`^(?:${NB_JSON})*$`, 'u');
const BLOCK_CONTENT = new RegExp(`^(?:${NB_CHAR}|\\n)*$`, 'u');
const INVISIBLE = /[\t\x7F-\xA0\u2028\u2029\uFEFF\uFFFE\uFFFF]/;
/* A document marker, which a top-level key cannot start with unquoted. */
const DOCUMENT_MARKER = /^(?:---|\.\.\.)(?=$|[ \t])/;

/** Where a scalar sits, and whether its text reads as another type. */
export interface ScalarPlace {
  /** Indent of the scalar's content (js-yaml's `shiftOfContent`): 2 per level. */
  indent: number;
  /** A mapping key. */
  isKey: boolean;
  /** The text, read as a plain scalar, resolves to something other than a string. */
  looksTyped: boolean;
}

/**
 * Choose the style js-yaml gives a string (its default style rules, in order).
 *
 * @param value - The string.
 * @param place - Where it sits.
 * @returns The style.
 */
export function chooseStyle(value: string, place: ScalarPlace): ScalarStyle {
  const plain =
    (value === '' || PLAIN.test(value)) &&
    !place.looksTyped &&
    value !== '=' &&
    // A top-level key (content indent 2) starts its line, where `---` or
    // `...` would read as a document marker.
    !(place.isKey && place.indent === 2 && DOCUMENT_MARKER.test(value));
  const single = SINGLE.test(value);
  const block = BLOCK_CONTENT.test(value);
  if (INVISIBLE.test(value) || /^\s+$/.test(value)) return 'double';
  if (!place.isKey) {
    const multiline = value.includes('\n');
    if (!block) {
      if (multiline) return 'double';
    } else {
      const width = foldWidth(place.indent);
      const fold = value
        .split('\n')
        .some(
          (l) => l.length > width && !l.startsWith(' ') && / [^ \t]/.test(l),
        );
      if (fold) return 'folded';
      if (multiline) return 'literal';
    }
  }
  if (plain) return 'plain';
  return single ? 'single' : 'double';
}

/** Indent every non-empty line. */
function indentLines(value: string, indent: number): string {
  const pad = ' '.repeat(indent);
  return value.replace(/[^\n]*\n|[^\n]+$/g, (line) =>
    line === '\n' ? line : pad + line,
  );
}

/** A block scalar's header: indentation indicator and chomping. */
function blockHeader(value: string): string {
  // The content sits one indent step (2) deeper than its parent.
  const indicator = /^\n* /.test(value) ? '2' : '';
  const clip = value.endsWith('\n');
  const keep = value.endsWith('\n\n');
  return `${indicator}${keep ? '+' : clip ? '' : '-'}\n`;
}

/** Fold one line at spaces so no part is longer than `width`. */
function foldLine(line: string, width: number): string {
  if (line === '' || line.startsWith(' ') || line.startsWith('\t')) return line;
  const breakRe = / [^ \t]/g;
  let start = 0;
  let curr = 0;
  let result = '';
  for (let match = breakRe.exec(line); match; match = breakRe.exec(line)) {
    const next = match.index;
    if (next - start > width) {
      const end = curr > start ? curr : next;
      result += `\n${line.slice(start, end)}`;
      start = end + 1;
    }
    curr = next;
  }
  result += '\n';
  result +=
    line.length - start > width && curr > start
      ? `${line.slice(start, curr)}\n${line.slice(curr + 1)}`
      : line.slice(start);
  return result.slice(1);
}

/** Fold a folded block scalar's content, line by line. */
function foldBlock(value: string, width: number): string {
  const moreIndented = (line: string): boolean => /^[ \t]/.test(line);
  const first = value.indexOf('\n');
  const head = first === -1 ? value : value.slice(0, first);
  let result = foldLine(head, width);
  let prevMore = value.startsWith('\n') || moreIndented(value);
  const lineRe = /(\n+)([^\n]*)/g;
  lineRe.lastIndex = head.length;
  for (let match = lineRe.exec(value); match; match = lineRe.exec(value)) {
    const [, prefix, line] = match;
    const more = moreIndented(line);
    const extra = !prevMore && !more && line !== '' ? '\n' : '';
    result += prefix + extra + foldLine(line, width);
    prevMore = more;
  }
  return result;
}

const ESCAPED = /["\\\p{Cc}\xA0\u2028\u2029\uD800-\uDFFF\uFEFF\uFFFE\uFFFF]/gu;
const NAMED_ESCAPES: Partial<Record<string, string>> = {
  '\0': '\\0',
  '\x07': '\\a',
  '\b': '\\b',
  '\t': '\\t',
  '\n': '\\n',
  '\v': '\\v',
  '\f': '\\f',
  '\r': '\\r',
  '\x1B': '\\e',
  '"': '\\"',
  '\\': '\\\\',
  '\x85': '\\N',
  '\xA0': '\\_',
  '\u2028': '\\L',
  '\u2029': '\\P',
};

/** Escape a character for a double-quoted scalar. */
function escapeChar(char: string): string {
  const named = NAMED_ESCAPES[char];
  if (named !== undefined) return named;
  const hex = char.charCodeAt(0).toString(16).toUpperCase();
  return char.charCodeAt(0) <= 0xff
    ? `\\x${hex.padStart(2, '0')}`
    : `\\u${hex.padStart(4, '0')}`;
}

/**
 * Write a string as js-yaml writes it at this place.
 *
 * @param value - The string.
 * @param place - Where it sits.
 * @returns The scalar's text (a block scalar starts with its header line).
 */
export function writeScalar(value: string, place: ScalarPlace): string {
  const { indent } = place;
  // Plain and single-quoted scalars are one line (see PLAIN and SINGLE).
  switch (chooseStyle(value, place)) {
    case 'plain':
      return value;
    case 'single':
      return `'${value.replace(/'/g, "''")}'`;
    case 'double':
      return `"${value.replace(ESCAPED, escapeChar)}"`;
    case 'literal':
      return `|${blockHeader(value)}${indentLines(value, indent).replace(/\n$/, '')}`;
    case 'folded': {
      const folded = foldBlock(value, foldWidth(indent));
      return `>${blockHeader(value)}${indentLines(folded, indent).replace(/\n$/, '')}`;
    }
  }
}
