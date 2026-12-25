/**
 * @module plugin/manifest.test
 * Static checks on the published plugin manifest: `apiKey` is optional and sensitive, and no machine path is in it.
 */

import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

interface Manifest {
  configSchema: {
    required?: string[];
    properties: Record<string, { type: string; default?: unknown }>;
  };
  uiHints: Record<string, { placeholder?: string; sensitive?: boolean }>;
}

const manifest = JSON.parse(
  readFileSync(new URL('../openclaw.plugin.json', import.meta.url), 'utf8'),
) as Manifest;

describe('openclaw.plugin.json', () => {
  const { properties } = manifest.configSchema;

  it('declares an optional, sensitive apiKey with no default', () => {
    expect(properties.apiKey.type).toBe('string');
    expect(properties.apiKey).not.toHaveProperty('default');
    expect(manifest.configSchema.required ?? []).not.toContain('apiKey');
    expect(manifest.uiHints.apiKey.sensitive).toBe(true);
  });

  it('carries no Windows drive-letter paths', () => {
    expect(JSON.stringify(manifest)).not.toMatch(/"[a-zA-Z]:[\\/]/);
  });
});
