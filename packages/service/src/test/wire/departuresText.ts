/**
 * @module test/wire/departuresText
 * Descriptions in the config schema that were wrong in 0.20.0 and have been corrected since, with the text the baseline holds. Pure.
 */

/** A JSON value. */
type Json = unknown;

/** The 0.20.0 text by the corrected one. */
const OLD_TEXTS: Partial<Record<string, string>> = {
  'Maximum number of commits to retain per root; older ones are squashed. Default: 100.':
    'Maximum number of versions to retain per file. Default: 100.',
};

/**
 * Deep-copy `value`, putting the 0.20.0 text back in every description that
 * was corrected.
 *
 * @param value - A config JSON schema (or part).
 * @param counter - Incremented per description restored.
 * @returns The schema with the 0.20.0 descriptions.
 */
export function restoreDescriptions(value: Json, counter: { n: number }): Json {
  if (Array.isArray(value)) {
    return value.map((v) => restoreDescriptions(v, counter));
  }
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => {
      const old =
        key === 'description' && typeof v === 'string'
          ? OLD_TEXTS[v]
          : undefined;
      if (old === undefined) return [key, restoreDescriptions(v, counter)];
      counter.n++;
      return [key, old];
    }),
  );
}
