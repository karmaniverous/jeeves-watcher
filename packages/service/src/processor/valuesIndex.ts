/**
 * @module processor/valuesIndex
 * Feeds the values index (facet values) with rule-extracted metadata: each matched rule records only its own fields (D209 part 4). Files only: source documents never update it.
 */

import type { ValuesManager } from '../values';

/**
 * Record, for every matched rule, the values of its own fields.
 *
 * @param valuesManager - Values index, if any.
 * @param ruleFields - Fields each matched rule records (`applyRules`'
 *   `ruleFields`).
 * @param metadata - The document's metadata (rules, then enrichment).
 */
export function updateValues(
  valuesManager: Pick<ValuesManager, 'update'> | undefined,
  ruleFields: Readonly<Record<string, readonly string[]>>,
  metadata: Record<string, unknown>,
): void {
  if (!valuesManager) return;
  for (const [ruleName, fields] of Object.entries(ruleFields)) {
    const own: Record<string, unknown> = {};
    for (const field of fields) {
      if (field in metadata) own[field] = metadata[field];
    }
    valuesManager.update(ruleName, own);
  }
}
