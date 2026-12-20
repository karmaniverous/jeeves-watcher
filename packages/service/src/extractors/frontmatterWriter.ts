/**
 * @module extractors/frontmatterWriter
 * Writes a render rule's front matter with `yaml`, byte for byte as js-yaml 5.6's `dump(obj, { skipInvalid: true })` wrote it (#287, spec Design 9), so no rendered document changes. Pure; no I/O.
 *
 * `yaml` builds and lays out the document (block mappings and sequences, a
 * two-space indent, anchors for repeated objects); strings, numbers and dates
 * are written as js-yaml wrote them (see `frontmatterScalar`), because no set
 * of `yaml` options reproduces js-yaml's quoting and folding.
 */

import {
  type Alias,
  Document,
  isAlias,
  isCollection,
  isScalar,
  type Scalar,
  type ScalarTag,
  type Tags,
  visit,
} from 'yaml';

import { looksTyped } from './frontmatterResolve';
import { chooseStyle, writeScalar } from './frontmatterScalar';

/** js-yaml's anchor names for repeated objects: `ref_0`, `ref_1`, ... */
const ANCHOR_PREFIX = 'ref_';

const STR = 'tag:yaml.org,2002:str';

/** Keys written as explicit pairs: still keys for `writeScalar`. */
const explicitKeyNodes = new WeakSet();

/** A number as js-yaml writes it: integers in decimal, floats in its float form. */
export function writeNumber(value: number): string {
  if (Number.isNaN(value)) return '.nan';
  if (value === Number.POSITIVE_INFINITY) return '.inf';
  if (value === Number.NEGATIVE_INFINITY) return '-.inf';
  if (Object.is(value, -0)) return '-0.0';
  const text = value.toString(10);
  return /^[-+]?[0-9]+e/.test(text) ? text.replace('e', '.e') : text;
}

const NUMBER = ['tag:yaml.org,2002:int', 'tag:yaml.org,2002:float'];
const TIMESTAMP = 'tag:yaml.org,2002:timestamp';
const MERGE = 'tag:yaml.org,2002:merge';

/** Write strings, numbers, timestamps and `<<` as js-yaml does. */
function customTags(tags: Tags): Tags {
  return tags.map((tag) => {
    if (typeof tag === 'string') return tag;
    if (tag.tag === STR)
      return {
        ...tag,
        stringify(item, ctx) {
          // Only strings reach the str tag: dropInvalid leaves nothing else.
          const value = String(item.value);
          return writeScalar(value, {
            indent: ctx.indent.length,
            isKey: ctx.implicitKey === true || explicitKeyNodes.has(item),
            looksTyped: looksTyped(value),
          });
        },
      } as ScalarTag;
    if (NUMBER.includes(tag.tag))
      return {
        ...tag,
        stringify: (item: Scalar) => writeNumber(Number(item.value)),
      } as ScalarTag;
    // A `<<` key is a string, quoted as js-yaml quotes it.
    if (tag.tag === MERGE)
      return { ...tag, stringify: () => "'<<'" } as ScalarTag;
    if (tag.tag === TIMESTAMP)
      return {
        ...tag,
        stringify: (item: Scalar) => (item.value as Date).toISOString(),
      } as ScalarTag;
    return tag;
  });
}

/**
 * Drop what js-yaml's `skipInvalid` drops: a key whose value it cannot write
 * (undefined, a function, a symbol, a bigint), and such an item in an array
 * (an undefined item becomes null). A repeated object stays one object, so it
 * is still written once with an anchor.
 *
 * Values front matter and JSON cannot produce, which only a custom map
 * function could return, are written as `yaml` writes them, not as js-yaml
 * did: a `Map`, `Set`, `RegExp`, `Buffer`, boxed primitive or class instance
 * (js-yaml dropped most of these, and wrote a `Buffer` as `!!binary`).
 */
function dropInvalid(
  value: unknown,
  seen = new Map<object, unknown>(),
): unknown {
  // A fresh Date each time: js-yaml writes a repeated Date twice, not as an
  // anchor and alias.
  if (value instanceof Date) return new Date(value.getTime());
  if (typeof value !== 'object' || value === null) return value;
  const known = seen.get(value);
  if (known !== undefined) return known;
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const item of value as unknown[]) {
      const next = item === undefined ? null : item;
      if (isWritable(next)) copy.push(dropInvalid(next, seen));
    }
    return copy;
  }
  const copy: Record<string, unknown> = {};
  seen.set(value, copy);
  for (const [key, item] of Object.entries(value))
    if (isWritable(item))
      // defineProperty: a `__proto__` key stays a key, not the prototype.
      Object.defineProperty(copy, key, {
        value: dropInvalid(item, seen),
        enumerable: true,
        writable: true,
        configurable: true,
      });
  return copy;
}

/** A value js-yaml can write. */
function isWritable(value: unknown): boolean {
  if (value instanceof Date) {
    // js-yaml writes only a Date in the years 0 to 9999.
    const year = value.getUTCFullYear();
    return year >= 0 && year <= 9999;
  }
  return !['undefined', 'function', 'symbol', 'bigint'].includes(typeof value);
}

/**
 * Name anchors as js-yaml does: `ref_<n>` in the order the repeated objects
 * are first met again.
 */
function renameAnchors(doc: Document): void {
  const names = new Map<string, string>();
  visit(doc, {
    Alias(_key, alias: Alias) {
      let name = names.get(alias.source);
      if (name === undefined) {
        name = `${ANCHOR_PREFIX}${String(names.size)}`;
        names.set(alias.source, name);
      }
      alias.source = name;
    },
  });
  visit(doc, (_key, node) => {
    if ((isScalar(node) || isCollection(node)) && node.anchor)
      node.anchor = names.get(node.anchor);
  });
}

/**
 * Mark the keys js-yaml writes as explicit (`? key`) that `yaml` would not:
 * a key with a line break. A block scalar type makes `yaml` write the pair
 * explicitly; the key's text still comes from `writeScalar`, so it stays
 * double-quoted. A key written longer than 1024 characters `yaml` makes
 * explicit itself, as js-yaml does, but `yaml` counts UTF-16 units where
 * js-yaml counts characters: a key of more than 512 astral characters (such
 * as emoji) whose written text is at most 1024 characters is explicit here
 * and implicit in js-yaml. Front matter keys come from render rules and are
 * never that long.
 */
function explicitKeys(doc: Document): void {
  visit(doc, {
    Pair(_key, pair) {
      const { key } = pair;
      if (
        isScalar(key) &&
        typeof key.value === 'string' &&
        key.value.includes('\n')
      ) {
        key.type = 'BLOCK_LITERAL';
        explicitKeyNodes.add(key);
      }
    },
  });
}

/**
 * Whether js-yaml ends the document with `...`: when the last node it writes
 * is a block scalar that keeps its final line breaks.
 */
function endsOpen(doc: Document): boolean {
  let last: { value: string; indent: number; isKey: boolean } | undefined;
  visit(doc, (key, node, path) => {
    if (isScalar(node)) {
      const indent = 2 * path.filter((n) => isCollection(n)).length;
      last =
        typeof node.value === 'string'
          ? { value: node.value, indent, isKey: key === 'key' }
          : undefined;
    } else if (isAlias(node) || (isCollection(node) && node.items.length === 0))
      last = undefined;
  });
  if (!last) return false;
  const { value } = last;
  const style = chooseStyle(value, { ...last, looksTyped: looksTyped(value) });
  return (style === 'literal' || style === 'folded') && value.endsWith('\n\n');
}

/**
 * Write front matter as js-yaml 5.6's `dump(obj, { skipInvalid: true })`.
 *
 * @param obj - The front-matter object.
 * @returns The YAML text, ending with a line break.
 */
export function stringifyFrontmatter(obj: Record<string, unknown>): string {
  const doc = new Document(dropInvalid(obj), {
    version: '1.1',
    customTags,
    anchorPrefix: ANCHOR_PREFIX,
  });
  renameAnchors(doc);
  explicitKeys(doc);
  const text = doc.toString({ indentSeq: true, lineWidth: 0 });
  return endsOpen(doc) ? `${text}...\n` : text;
}
