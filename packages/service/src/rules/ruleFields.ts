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
      `Rule "${rule}" property "${property}": its set (or an element of an array set) resolved to an object or an array holding one, which is not written (logged once per rule and property)`,
    );
  };
}

/**
 * Tracks, per matched rule, the fields it produced and the fields its schema
 * declares, and yields the fields each rule records (see
 * `ApplyRulesResult.ruleFields`): the fields it produced, plus the fields it
 * declares that no matched rule produced.
 */
export class RuleFieldTracker {
  private readonly produced = new Map<string, Set<string>>();
  private readonly declared = new Map<string, readonly string[]>();
  private current = { rule: '', produced: new Set<string>() };

  /** Start the next matched rule; later calls record against it. */
  match(rule: string): void {
    this.current = { rule, produced: new Set() };
    this.produced.set(rule, this.current.produced);
  }

  /** Record the fields the current rule's schema declares. */
  declare(fields: readonly string[]): void {
    this.declared.set(this.current.rule, fields);
  }

  /** Record fields the current rule's `set` or `map` produced. */
  produce(fields: Iterable<string>): void {
    for (const field of fields) this.current.produced.add(field);
  }

  /** The fields each matched rule records, by rule name in match order. */
  ruleFields(): Record<string, string[]> {
    const producedByAny = new Set<string>();
    for (const fields of this.produced.values()) {
      for (const field of fields) producedByAny.add(field);
    }
    const result: Record<string, string[]> = {};
    for (const [rule, own] of this.produced) {
      const fields = new Set(own);
      for (const field of this.declared.get(rule) ?? []) {
        if (!producedByAny.has(field)) fields.add(field);
      }
      result[rule] = [...fields];
    }
    return result;
  }
}
