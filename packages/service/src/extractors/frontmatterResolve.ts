/**
 * @module extractors/frontmatterResolve
 * Whether a front-matter string, written plain, has the form of another type under js-yaml 5.6's dump schema (YAML 1.1 null, bool, int, float, timestamp and merge, plus the YAML 1.2 core int and float forms), so it is quoted exactly when js-yaml quotes it (#287). Like js-yaml 5.6 it checks the form only: a date that does not exist or a number too large to hold is still quoted. Pure; no I/O.
 */

const NULLS = new Set(['', '~', 'null', 'Null', 'NULL']);

const BOOLS = new Set(
  ['true', 'false', 'y', 'n', 'yes', 'no', 'on', 'off'].flatMap((word) => [
    word,
    word[0].toUpperCase() + word.slice(1),
    word.toUpperCase(),
  ]),
);

const INT_11 =
  /^(?:[-+]?0b[0-1_]+|[-+]?0[0-7_]+|[-+]?0x[0-9a-fA-F_]+|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+|[-+]?(?:0|[1-9][0-9_]*))$/;
const INT_CORE = /^(?:0o[0-7]+|0x[0-9a-fA-F]+|[-+]?[0-9]+)$/;
const FLOAT_11 =
  /^(?:[-+]?(?:(?:[0-9][0-9_]*)?\.[0-9_]*)(?:[eE][-+][0-9]+)?|[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const FLOAT_CORE =
  /^(?:[-+]?[0-9]+(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?|[-+]?\.[0-9]+(?:[eE][-+]?[0-9]+)?|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIMESTAMP =
  /^[0-9]{4}-[0-9][0-9]?-[0-9][0-9]?(?:[Tt]|[ \t]+)[0-9][0-9]?:[0-9]{2}:[0-9]{2}(?:\.[0-9]*)?(?:[ \t]*(?:Z|[-+][0-9][0-9]?(?::[0-9]{2})?))?$/;

/**
 * Whether a plain scalar with this text has the form of something other than
 * a string under js-yaml's dump schema.
 *
 * @param text - The text.
 * @returns True when it must be quoted to stay a string.
 */
export function looksTyped(text: string): boolean {
  return (
    NULLS.has(text) ||
    BOOLS.has(text) ||
    text === '<<' ||
    [INT_11, INT_CORE, FLOAT_11, FLOAT_CORE, DATE, TIMESTAMP].some((pattern) =>
      pattern.test(text),
    )
  );
}
