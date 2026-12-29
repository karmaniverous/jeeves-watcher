import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

interface Manifest {
  uiHints: Record<string, { placeholder?: string; sensitive?: boolean }>;
}

const manifest = JSON.parse(
  readFileSync(new URL('../openclaw.plugin.json', import.meta.url), 'utf8'),
) as Manifest;

describe('openclaw.plugin.json', () => {
  it(
    'marks apiKey as sensitive',
    {
      meta: {
        harm: 'secrets',
        catches:
          'The settings page of OpenClaw shows the API key in plain text.',
      },
    },
    () => {
      expect(manifest.uiHints.apiKey.sensitive).toBe(true);
    },
  );
});
