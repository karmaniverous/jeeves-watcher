import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  type Mock,
  vi,
} from 'vitest';

import { watcherDescriptor } from '../../descriptor';
import { PUBLIC_CONFIG_KEYS } from '../publicConfig';
import { createCatalogConfigApplySource } from './configApplyHandler';

const baseConfig = {
  watch: { paths: ['**/*.md'], debounceMs: 100 },
  embedding: { provider: 'mock', model: 'test', dimensions: 3 },
  vectorStore: { url: 'http://localhost:6333', collectionName: 'test' },
  inferenceRules: [
    { name: 'keep-me', description: 'kept', match: { type: 'object' } },
  ],
};

describe('createCatalogConfigApplySource over a real file', () => {
  let dir: string;
  let configPath: string;
  let source: ReturnType<typeof createCatalogConfigApplySource>;
  let onConfigApply: Mock<(config: unknown) => Promise<void>>;

  const readConfig = () =>
    JSON.parse(readFileSync(configPath, 'utf8')) as Record<string, unknown>;

  /** Apply a validated body; shaped like an inject reply for readability. */
  const post = async (payload: {
    patch: Record<string, unknown>;
    replace?: boolean;
  }) => {
    const result = await source(payload);
    return {
      statusCode: result.status,
      json: () => result.body,
      body: JSON.stringify(result.body),
    };
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'jw-config-apply-'));
    configPath = join(dir, 'custom-name.json');
    writeFileSync(configPath, JSON.stringify(baseConfig, null, 2));
    onConfigApply = vi
      .fn<(config: unknown) => Promise<void>>()
      .mockResolvedValue(undefined);
    source = createCatalogConfigApplySource({
      descriptor: watcherDescriptor,
      configPath,
      onConfigApply,
    });
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it(
    'deep-merges a single nested key without dropping siblings',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Changing one setting drops the settings next to it from the config file.',
      },
    },
    async () => {
      const res = await post({ patch: { watch: { debounceMs: 500 } } });
      expect(res.statusCode).toBe(200);
      const written = readConfig();
      expect(written.watch).toMatchObject({
        paths: ['**/*.md'],
        debounceMs: 500,
      });
      expect(written.embedding).toMatchObject(baseConfig.embedding);
    },
  );

  it(
    'merges inferenceRules by name',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'Changing one rule drops all the other rules from the config file.',
      },
    },
    async () => {
      const res = await post({
        patch: {
          inferenceRules: [
            { name: 'new-rule', description: 'new', match: { type: 'object' } },
          ],
        },
      });
      expect(res.statusCode).toBe(200);
      const names = (readConfig().inferenceRules as { name: string }[]).map(
        (r) => r.name,
      );
      expect(names).toEqual(['keep-me', 'new-rule']);
    },
  );

  it(
    'rejects a patch that makes the merged config invalid',
    {
      meta: {
        harm: 'outage',
        catches:
          'An invalid setting is saved, so the service cannot start again.',
      },
    },
    async () => {
      const res = await post({ patch: { embedding: { dimensions: 'three' } } });
      expect(res.statusCode).toBe(400);
      expect(readConfig()).toEqual(baseConfig);
      expect(onConfigApply).not.toHaveBeenCalled();
    },
  );

  it(
    'never echoes secrets: the returned config is allow-listed like GET /config',
    {
      meta: {
        harm: 'secrets',
        catches: 'The reply to a config change shows the keys in the config.',
      },
    },
    async () => {
      writeFileSync(
        configPath,
        JSON.stringify({
          ...baseConfig,
          embedding: { ...baseConfig.embedding, apiKey: 'embed-secret' },
          api: { apiKey: 'api-secret' },
          vcs: { defaultAccessToken: 'vcs-secret' },
          sources: {
            app: {
              url: 'http://x/{id}',
              headers: { Authorization: 'Bearer source-secret' },
            },
          },
        }),
      );
      const res = await post({ patch: { watch: { debounceMs: 250 } } });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { applied: boolean; config: object };
      expect(body.applied).toBe(true);
      for (const key of Object.keys(body.config)) {
        expect(PUBLIC_CONFIG_KEYS).toContain(key);
      }
      for (const key of ['api', 'sources', 'embedding', 'vectorStore']) {
        expect(body.config).not.toHaveProperty(key);
      }
      expect(body.config).toMatchObject({ watch: { debounceMs: 250 } });
      expect(res.body).not.toMatch(/secret/);
    },
  );

  it(
    'reports a failed apply callback as 200 with warning, still redacted',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A saved setting that could not be applied is reported as applied.',
      },
    },
    async () => {
      writeFileSync(
        configPath,
        JSON.stringify({ ...baseConfig, api: { apiKey: 'api-secret' } }),
      );
      onConfigApply.mockRejectedValueOnce(new Error('reload failed'));
      const res = await post({ patch: {} });
      expect(res.statusCode).toBe(200);
      const body = res.json() as { warning: string; config: object };
      // jeeves 0.11 sends a fixed warning; the error text goes to the log.
      expect(body.warning).toBe(
        'The config was written but could not be applied.',
      );
      expect(res.body).not.toContain('reload failed');
      expect(body.config).not.toHaveProperty('api');
      expect(res.body).not.toContain('api-secret');
    },
  );
});
