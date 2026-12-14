/**
 * @module rules/resolveSet
 * Resolves one property's `set` against the attributes without writing object text or empty strings (D209 parts 1 and 3). Pure.
 */

import type Handlebars from 'handlebars';

import type { RuleAttributes } from './attributes';
import {
  holdsObject,
  lookupPath,
  resolveTemplateVars,
  singleExpressionPath,
} from './templates';

/** A resolved `set`: the value (`undefined` = unset), or unsafe. */
export type ResolvedSet = { value: unknown } | { unsafe: true };

/**
 * Resolve one string `set`. A `set` that is exactly one `{{path}}` is read
 * raw first: an object, or an array holding one, is unsafe (never rendered
 * as `[object Object]`); an array of primitives into an `array` property is
 * kept as the array. Anything else renders as a Handlebars template, and a
 * render of `""` leaves the field unset.
 *
 * @param template - The `set` string.
 * @param type - The property's declared type.
 * @param attributes - The attributes to resolve against.
 * @param hbs - Handlebars instance with registered helpers.
 * @returns The resolved value, or unsafe.
 */
export function resolveSetString(
  template: string,
  type: string | undefined,
  attributes: RuleAttributes,
  hbs: typeof Handlebars,
): ResolvedSet {
  const path = singleExpressionPath(template);
  if (path !== undefined) {
    const raw = lookupPath(attributes, path);
    if (holdsObject(raw)) return { unsafe: true };
    if (Array.isArray(raw) && type === 'array') return { value: raw };
  }
  const rendered = resolveTemplateVars(template, attributes, hbs);
  return { value: rendered === '' ? undefined : rendered };
}

/**
 * Resolve an array `set` element by element, as {@link resolveSetString}
 * resolves a string: an element that resolves to an object, or renders
 * `""`, is dropped; an element that is not a string is kept as it is. When
 * every element of a non-empty `set` is dropped, the field is left unset.
 *
 * @param template - The `set` array.
 * @param attributes - The attributes to resolve against.
 * @param hbs - Handlebars instance with registered helpers.
 * @returns The array (`undefined` = unset) and whether an element was
 *   unsafe.
 */
export function resolveSetArray(
  template: readonly unknown[],
  attributes: RuleAttributes,
  hbs: typeof Handlebars,
): { value: unknown[] | undefined; unsafe: boolean } {
  let unsafe = false;
  const value: unknown[] = [];
  for (const item of template) {
    if (typeof item !== 'string') {
      value.push(item);
      continue;
    }
    const resolved = resolveSetString(item, undefined, attributes, hbs);
    if ('unsafe' in resolved) unsafe = true;
    else if (resolved.value !== undefined) value.push(resolved.value);
  }
  const unset = value.length === 0 && template.length > 0;
  return { value: unset ? undefined : value, unsafe };
}
