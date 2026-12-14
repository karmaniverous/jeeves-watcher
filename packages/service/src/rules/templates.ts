/**
 * @module rules/templates
 * Resolves Handlebars template expressions in rule `set` objects against file attributes, and reads the raw value behind a `set` that is one bare path expression (`{{json.a.b}}`). Pure.
 */

import type Handlebars from 'handlebars';

import type { RuleAttributes } from './attributes';

/**
 * Resolve a Handlebars template expression against file attributes.
 *
 * @param value - The value to resolve (strings are compiled as Handlebars templates).
 * @param attributes - The file or source attributes for variable lookup.
 * @param hbs - Handlebars instance with registered helpers.
 * @returns The resolved value.
 */
export function resolveTemplateVars(
  value: unknown,
  attributes: RuleAttributes,
  hbs: typeof Handlebars,
): unknown {
  if (typeof value !== 'string') return value;
  return hbs.compile(value, { noEscape: true })(attributes);
}

/**
 * One bare path expression and nothing else: `{{a.b}}`, `{{ a.b }}` or
 * `{{a.[0].b}}`. A helper call (`{{lower a}}`), a block, a triple-stash or
 * surrounding text does not match.
 */
const SINGLE_PATH =
  /^\{\{\s*([A-Za-z_$][\w$-]*(?:\.(?:[\w$-]+|\[[^\]]+\]))*)\s*\}\}$/;

/**
 * The path of a `set` template that is exactly one bare path expression.
 *
 * @param template - The `set` value.
 * @returns The path (e.g. `json.participants`), or `undefined`.
 */
export function singleExpressionPath(template: unknown): string | undefined {
  if (typeof template !== 'string') return undefined;
  return SINGLE_PATH.exec(template)?.[1];
}

/** One path segment: `[literal key]` (dots allowed inside) or a bare name. */
const SEGMENT = /\[[^\]]+\]|[^.]+/g;

/**
 * Read the value at a dotted Handlebars path: `[x]` segments are unwrapped
 * (a dot inside is part of the key), and a leading `this` is the attributes
 * themselves. Own properties only.
 *
 * @param attributes - The attributes the template would render against.
 * @param path - A path from {@link singleExpressionPath}.
 * @returns The value, or `undefined` when any segment is missing.
 */
export function lookupPath(attributes: RuleAttributes, path: string): unknown {
  const segments = Array.from(path.matchAll(SEGMENT), ([s]) =>
    s.startsWith('[') ? s.slice(1, -1) : s,
  );
  if (segments[0] === 'this') segments.shift();
  let current: unknown = attributes;
  for (const segment of segments) {
    if (
      current === null ||
      typeof current !== 'object' ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

/**
 * Whether a value cannot be written as a facet value: a plain object, or an
 * array holding one (Handlebars would render it as `[object Object]`).
 *
 * @param value - A raw value from {@link lookupPath}.
 * @returns True for an object or an array holding an object.
 */
export function holdsObject(value: unknown): boolean {
  const isObject = (v: unknown) => v !== null && typeof v === 'object';
  if (Array.isArray(value)) return value.some(isObject);
  return isObject(value);
}
