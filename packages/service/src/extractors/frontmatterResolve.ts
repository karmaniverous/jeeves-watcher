/**
 * @module extractors/frontmatterResolve
 * Whether a front-matter string, written plain, would read back as another type under js-yaml 5.5.0's dump schema (YAML 1.1 null, bool, int, float, timestamp and merge, plus the YAML 1.2 core int and float forms), so it is quoted exactly when js-yaml quoted it (#287). Pure; no I/O.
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
const FLOAT_SPECIAL = /^(?:[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$/;
const DATE = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const TIMESTAMP =
  /^([0-9]{4})-([0-9][0-9]?)-([0-9][0-9]?)(?:[Tt]|[ \t]+)([0-9][0-9]?):([0-9]{2}):([0-9]{2})(?:\.[0-9]*)?(?:[ \t]*(?:Z|[-+]([0-9][0-9]?)(?::([0-9]{2}))?))?$/;

/** Split off a sign: [sign, rest]. */
function unsign(text: string): [number, string] {
  const sign = text.startsWith('-') ? -1 : 1;
  return [sign, /^[-+]/.test(text) ? text.slice(1) : text];
}

/** Base-60 parts (`1:20:30`) as one number. */
function sexagesimal(text: string): number {
  return text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
}

/** js-yaml's YAML 1.1 int: matched and finite. */
function isInt11(text: string): boolean {
  if (!INT_11.test(text)) return false;
  const [sign, digits] = unsign(text.replace(/_/g, ''));
  let value: number;
  if (digits.startsWith('0b')) value = parseInt(digits.slice(2), 2);
  else if (digits.startsWith('0x')) value = parseInt(digits.slice(2), 16);
  else if (digits.includes(':')) value = sexagesimal(digits);
  else if (digits !== '0' && digits.startsWith('0'))
    value = parseInt(digits, 8);
  else value = parseInt(digits, 10);
  return Number.isFinite(sign * value);
}

/** js-yaml's YAML 1.2 core int: matched and finite. */
function isIntCore(text: string): boolean {
  if (!INT_CORE.test(text)) return false;
  const [, digits] = unsign(text);
  const radix = digits.startsWith('0o') ? 8 : digits.startsWith('0x') ? 16 : 10;
  return Number.isFinite(
    parseInt(radix === 10 ? digits : digits.slice(2), radix),
  );
}

/** js-yaml's float (1.1 or core): matched, and finite or `.inf`/`.nan`. */
function isFloat(text: string, pattern: RegExp): boolean {
  if (!pattern.test(text)) return false;
  if (FLOAT_SPECIAL.test(text)) return true;
  const [, digits] = unsign(text.toLowerCase().replace(/_/g, ''));
  const value = digits.includes(':') ? sexagesimal(digits) : parseFloat(digits);
  return Number.isFinite(value);
}

/** A real calendar day (js-yaml refuses 2026-02-30). */
function isDay(year: string, month: string, day: string): boolean {
  const date = new Date(Date.UTC(+year, +month - 1, +day));
  date.setUTCFullYear(+year, +month - 1, +day);
  return (
    date.getUTCFullYear() === +year &&
    date.getUTCMonth() === +month - 1 &&
    date.getUTCDate() === +day
  );
}

/** js-yaml's timestamp: a date, or a date and time, that exists. */
function isTimestamp(text: string): boolean {
  const date = DATE.exec(text);
  if (date) return isDay(date[1], date[2], date[3]);
  const stamp = TIMESTAMP.exec(text);
  if (!stamp) return false;
  const [, year, month, day, hour, minute, second, offHour, offMinute] = stamp;
  if (+hour > 23 || +minute > 59 || +second > 59) return false;
  if (!isDay(year, month, day)) return false;
  return !(offHour && (+offHour > 23 || +offMinute > 59));
}

/**
 * Whether a plain scalar with this text reads back as something other than a
 * string under js-yaml's dump schema.
 *
 * @param text - The text.
 * @returns True when it must be quoted to stay a string.
 */
export function looksTyped(text: string): boolean {
  return (
    NULLS.has(text) ||
    BOOLS.has(text) ||
    text === '<<' ||
    isInt11(text) ||
    isIntCore(text) ||
    isFloat(text, FLOAT_11) ||
    isFloat(text, FLOAT_CORE) ||
    isTimestamp(text)
  );
}
