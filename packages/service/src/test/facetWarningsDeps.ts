/**
 * @module test/facetWarningsDeps
 * Shared helpers for the facet warning tests: a silent logger with a `warn` spy, and a one-rule resolved schema.
 */

import pino from 'pino';
import { vi } from 'vitest';

import type { RuleSchema } from '../api/catalog/ruleSchemas';

/** A silent logger whose `warn` is a spy. */
export function spyLogger() {
  const logger = pino({ level: 'silent' });
  const warn = vi.spyOn(logger, 'warn');
  return { logger, warn };
}

/** One resolved rule schema. */
export const schema = (
  name: string,
  properties: RuleSchema['properties'],
): RuleSchema => ({ rule: name, properties });
