/**
 * @module index.test
 * What OpenClaw needs to know in advance of what the plugin registers.
 */

import { readFileSync } from 'node:fs';

import {
  recordRegisteredHooks,
  validateConversationHooks,
} from '@karmaniverous/jeeves';
import { describe, expect, it } from 'vitest';

import register from './index.js';

const readJson = (name: string): unknown =>
  JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), 'utf8'));

describe('register', () => {
  it(
    'registers the tools that the manifest declares',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'A new tool is missing from the manifest, so OpenClaw never offers it to the agent.',
      },
    },
    () => {
      const names: string[] = [];
      register({
        registerTool: (tool) => {
          names.push(tool.name);
        },
        on: () => undefined,
        logger: { warn: () => undefined },
      });
      const { contracts } = readJson('openclaw.plugin.json') as {
        contracts: { tools: string[] };
      };
      expect(names.sort()).toEqual([...contracts.tools].sort());
    },
  );

  it(
    'registers its prompt hook, declared in package.json',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          "OpenClaw drops the hook, so the agent never gets the watcher's rules.",
      },
    },
    async () => {
      const hooks = await recordRegisteredHooks(register, {
        pluginConfig: { configRoot: '/srv/jeeves/config' },
      });
      expect(
        validateConversationHooks(readJson('package.json'), hooks),
      ).toEqual(['before_prompt_build']);
    },
  );
});
