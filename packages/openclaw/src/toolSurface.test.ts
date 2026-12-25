/**
 * @module plugin/toolSurface.test
 * Agent-facing surface: every registered tool's name, description, parameters, `catalogMode` and registration options, and the injected prompt rules are pinned in `test/surface-0.18.0/` (spec #281 A6). Any change to the surface changes these files.
 */

import type {
  PluginApi,
  PromptBuildHandler,
  ToolDescriptor,
  ToolRegistrationOptions,
} from '@karmaniverous/jeeves';
import { describe, expect, it } from 'vitest';

import register from './index.js';

/** One registered tool, as the surface fixture records it. */
type ToolSurface = Pick<
  ToolDescriptor,
  'name' | 'description' | 'parameters'
> & {
  catalogMode?: string;
  options?: ToolRegistrationOptions;
};

/** Register the plugin against a capturing API. */
async function capture(): Promise<{ tools: ToolSurface[]; rules: string }> {
  const tools: ToolSurface[] = [];
  const hooks: [string, unknown][] = [];
  const api: PluginApi = {
    registerTool: (tool: ToolDescriptor, options?: ToolRegistrationOptions) => {
      const { catalogMode } = tool as ToolDescriptor & { catalogMode?: string };
      tools.push({
        name: tool.name,
        description: tool.description,
        parameters: tool.parameters,
        ...(catalogMode ? { catalogMode } : {}),
        ...(options ? { options } : {}),
      });
    },
    on: (name: string, handler: unknown) => {
      hooks.push([name, handler]);
    },
    logger: { warn: () => undefined },
  };
  register(api);
  const hook = hooks.find(([name]) => name === 'before_prompt_build');
  const handler = hook?.[1] as PromptBuildHandler;
  const result = (await handler({ prompt: '', messages: [] }, {})) as {
    appendSystemContext?: string;
  };
  return { tools, rules: result.appendSystemContext ?? '' };
}

describe('plugin agent-facing surface', async () => {
  const { tools, rules } = await capture();

  it('matches the pinned 0.18.0 tool surface', async () => {
    await expect(`${JSON.stringify(tools, null, 2)}\n`).toMatchFileSnapshot(
      './test/surface-0.18.0/tools.json',
    );
  });

  it('matches the pinned 0.18.0 prompt rules', async () => {
    await expect(rules).toMatchFileSnapshot(
      './test/surface-0.18.0/promptRules.md',
    );
  });
});
