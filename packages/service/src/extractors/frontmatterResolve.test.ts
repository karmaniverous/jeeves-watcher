import { dump } from 'js-yaml';
import { describe, expect, it } from 'vitest';

import { looksTyped } from './frontmatterResolve';

/** Whether js-yaml quoted this text, i.e. read it as another type. */
const jsYamlQuotes = (text: string): boolean =>
  dump({ a: text }, { skipInvalid: true }) !== `a: ${text}\n`;

const HUGE = '9'.repeat(400);

describe('looksTyped', () => {
  it.each([
    // null and bool, in their three spellings
    ['', true],
    ['~', true],
    ['Null', true],
    ['nULL', false],
    ['Yes', true],
    ['OFF', true],
    ['oN', false],
    ['<<', true],
    // YAML 1.1 ints: binary, octal, hex, base 60, decimal
    ['0b101', true],
    ['-0b1_0', true],
    ['017', true],
    ['0_17', true],
    ['0x1F', true],
    ['190:20:30', true],
    ['1_000', true],
    ['-0', true],
    // YAML 1.2 core ints: 0o octal and leading-zero decimal
    ['0o17', true],
    ['09', true],
    ['-09', true],
    [`0x${'F'.repeat(300)}`, true],
    // floats, both schemas
    ['1.5', true],
    ['.5', true],
    ['1e5', true],
    ['1.e+5', true],
    ['1_0.5', true],
    ['190:20:30.15', true],
    ['-.inf', true],
    ['.NaN', true],
    ['.nAn', false],
    [`${HUGE}.5`, true],
    [`1e${HUGE}`, true],
    // the form is enough (js-yaml 5.6): too large to hold is still quoted
    [HUGE, true],
    [`0${'7'.repeat(320)}`, true],
    [`0${'7'.repeat(400)}`, true],
    // timestamps by form, whether or not the day and time exist
    ['2026-12-20', true],
    ['2026-02-30', true],
    ['2026-1-2 3:04:05', true],
    ['2026-12-20T07:13:00.5Z', true],
    ['2026-12-20t07:13:00 +08', true],
    ['2026-12-20T07:13:00-08:30', true],
    ['2026-12-20T24:00:00Z', true],
    ['2026-12-20T07:60:00Z', true],
    ['2026-12-20T07:13:60Z', true],
    ['2026-12-20T07:13:00+24', true],
    ['2026-12-20T07:13:00+08:60', true],
    ['2026-13-20T07:13:00Z', true],
    // plain strings
    ['word', false],
    ['1.2.3', false],
  ])('%j → %s, as js-yaml reads it', (text, typed) => {
    expect(looksTyped(text)).toBe(typed);
    expect(jsYamlQuotes(text)).toBe(typed);
  });
});
