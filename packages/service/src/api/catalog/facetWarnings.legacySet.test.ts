/**
 * @module api/catalog/facetWarnings.legacySet.test
 * The pre-0.5 `${…}` set check (D209 part 2): which sets it reports and the warning it logs.
 */

import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { findLegacySetSyntax, warnLegacySetSyntax } from './facetWarnings';
import type { RuleSchema } from './ruleSchemas';

/** A silent logger whose `warn` is a spy. */
function spyLogger() {
  const logger = pino({ level: 'silent' });
  const warn = vi.spyOn(logger, 'warn');
  return { logger, warn };
}

/** One resolved rule schema. */
const schema = (
  name: string,
  properties: RuleSchema['properties'],
): RuleSchema => ({ rule: name, properties });

describe('findLegacySetSyntax (D209 part 2)', () => {
  it('reports a ${…} set, in a string or an array element, once per property', () => {
    expect(
      findLegacySetSyntax([
        schema('a', {
          old: { type: 'string', set: '${json.name}' },
          mixed: { type: 'array', set: ['x', 'Hi ${json.name}', '${json.y}'] },
          ok: { type: 'string', set: '{{json.name}}' },
          none: { type: 'string' },
          price: { type: 'string', set: '$5' },
          dollar: { type: 'string', set: '${{json.price}}' },
        }),
      ]),
    ).toEqual([
      { rule: 'a', property: 'old', set: '${json.name}' },
      { rule: 'a', property: 'mixed', set: 'Hi ${json.name}' },
    ]);
  });
});

describe('warnLegacySetSyntax', () => {
  it('warns once per legacy set, naming rule and property', () => {
    const { logger, warn } = spyLogger();
    warnLegacySetSyntax(
      [schema('a', { old: { type: 'string', set: '${json.name}' } })],
      logger,
    );
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      { rule: 'a', property: 'old', set: '${json.name}' },
      expect.stringContaining(
        'Rule "a" property "old" has a set in the ${…} syntax',
      ),
    );
    expect(warn.mock.calls[0]?.[1]).toContain('Use Handlebars: {{json.name}}');
  });

  it('is silent for Handlebars sets', () => {
    const { logger, warn } = spyLogger();
    warnLegacySetSyntax(
      [schema('a', { ok: { type: 'string', set: '{{json.name}}' } })],
      logger,
    );
    expect(warn).not.toHaveBeenCalled();
  });
});
