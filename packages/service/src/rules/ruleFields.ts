/**
 * @module rules/ruleFields
 * Per-rule bookkeeping for the values index (D209 part 4): which fields each matched rule records, and the once-per-rule-and-property warning for an object-valued `set`. Pure, apart from the shared warned-key set.
 */

/** Object-valued `set` warnings already logged in this process. */
const processWarnedObjectSets = new Set<string>();

/**
 * A callback for `resolveAndCoerce`'s `onUnsafe` that warns once per rule
 * and property about a `set` resolving to an object.
 *
 * @param rule - Rule name.
 * @param warn - Logs a warning.
 * @param warned - `rule\u0000property` keys already warned about (defaults
 *   to one set for the process).
 * @returns The callback.
 */
export function objectSetWarner(
  rule: string,
  warn: (msg: string) => void,
  warned: Set<string> = processWarnedObjectSets,
): (property: string) => void {
  return (property) => {
    const key = `${rule}\u0000${property}`;
    if (warned.has(key)) return;
    warned.add(key);
    warn(
      `Rule "${rule}" property "${property}": its set resolved to an object or an array holding one, which is not written; the field is left unset (logged once per rule and property)`,
    );
  };
}

/**
 * The fields each matched rule records (see `ApplyRulesResult.ruleFields`):
 * the fields it produced, plus the fields it declares that no matched rule
 * produced.
 *
 * @param matchedRules - Matched rule names, in order.
 * @param produced - Fields each rule's `set` or `map` produced.
 * @param declared - Fields each rule's schema declares.
 * @returns Fields by rule name.
 */
export function ruleFieldsOf(
  matchedRules: readonly string[],
  produced: ReadonlyMap<string, ReadonlySet<string>>,
  declared: ReadonlyMap<string, readonly string[]>,
): Record<string, string[]> {
  const producedByAny = new Set<string>();
  for (const fields of produced.values()) {
    for (const field of fields) producedByAny.add(field);
  }
  const result: Record<string, string[]> = {};
  for (const rule of matchedRules) {
    const fields = new Set(produced.get(rule));
    for (const field of declared.get(rule) ?? []) {
      if (!producedByAny.has(field)) fields.add(field);
    }
    result[rule] = [...fields];
  }
  return result;
}
