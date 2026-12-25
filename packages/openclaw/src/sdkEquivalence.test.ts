/**
 * @module plugin/sdkEquivalence.test
 * The differences from 0.19.0 by construction (D205 (3)), pinned: a reply the response schema does not accept, a field it does not declare and keys out of schema order, each run through 0.19.0's call path (core's toolset) and through the SDK against one local server; both must send the same request. Also: every HTTP tool has an SDK call.
 */

import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type {
  PluginApi,
  ToolDescriptor,
  ToolResult,
} from '@karmaniverous/jeeves';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  createCatalogTools,
  createCoreToolset,
  SDK_CALLS,
  WATCHER_TOOL_NAMES,
} from './catalogTools.js';
import { createWatcherComponent } from './watcherComponent.js';

/** A watcher reply. */
interface Reply {
  status: number;
  contentType: string;
  body: unknown;
}

let reply: Reply;
/** What the server received since the last reset: method, URL, headers, body. */
let received: string[] = [];
let server: Server;
let base = '';

beforeAll(async () => {
  server = createServer((req, res) => {
    let data = '';
    req.on('data', (chunk: Buffer) => (data += chunk.toString()));
    req.on('end', () => {
      received.push(
        [
          req.method,
          req.url,
          req.headers.authorization ?? '-',
          req.headers['content-type'] ?? '-',
          data,
        ].join(' '),
      );
      res.writeHead(reply.status, { 'content-type': reply.contentType });
      res.end(
        typeof reply.body === 'string'
          ? reply.body
          : JSON.stringify(reply.body),
      );
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(() => {
  server.close();
});

/** 0.19.0's tools and the SDK tools for one plugin config. */
function toolsets(pluginConfig: Record<string, unknown>): {
  old: Map<string, ToolDescriptor>;
  sdk: Map<string, ToolDescriptor>;
} {
  const api: PluginApi = { pluginConfig, registerTool: () => undefined };
  const component = createWatcherComponent('0.0.0-test');
  return {
    old: new Map(createCoreToolset(api, component).map((t) => [t.name, t])),
    sdk: createCatalogTools(api, component),
  };
}

/** Run a tool through both paths; both must send the same requests. */
async function both(
  pluginConfig: Record<string, unknown>,
  name: string,
  params: Record<string, unknown>,
): Promise<[ToolResult, ToolResult]> {
  const { old, sdk } = toolsets(pluginConfig);
  received = [];
  const oldResult = await old.get(name)!.execute('old', params);
  const oldRequests = received;
  received = [];
  const sdkResult = await sdk.get(name)!.execute('sdk', params);
  expect(received).toEqual(oldRequests);
  return [oldResult, sdkResult];
}

const config = () => ({ apiUrl: base, apiKey: 'equivalence-key' });

describe('SDK_CALLS', () => {
  it('covers every HTTP tool', () => {
    expect([...SDK_CALLS.keys()].sort()).toEqual(
      WATCHER_TOOL_NAMES.filter((name) => name !== 'watcher_service').sort(),
    );
  });
});

describe('differences by construction (listed for the owner)', () => {
  it('drops a field the response schema does not declare', async () => {
    reply = {
      status: 200,
      contentType: 'application/json',
      body: { excluded: false, extra: 1 },
    };
    const [old, sdk] = await both(config(), 'watcher_check_vcs_exclusion', {
      path: '/r/a.md',
    });
    expect(old.content[0]?.text).toContain('"extra": 1');
    expect(sdk.content[0]?.text).not.toContain('extra');
  });

  it('prints a reply in the response schema key order', async () => {
    reply = {
      status: 200,
      contentType: 'application/json',
      body: '[{"payload":{"file_path":"a.md"},"score":0.9,"id":"p1"}]',
    };
    const [old, sdk] = await both(config(), 'watcher_search', { query: 'q' });
    const [oldText, sdkText] = [old, sdk].map(
      (result) => result.content[0]?.text,
    );
    expect(oldText).not.toBe(sdkText);
    expect(JSON.parse(sdkText)).toEqual(JSON.parse(oldText));
    expect(Object.keys((JSON.parse(sdkText) as object[])[0])).toEqual([
      'id',
      'score',
      'payload',
    ]);
  });

  it('answers an error for a reply the response schema rejects', async () => {
    reply = {
      status: 200,
      contentType: 'application/json',
      body: [{ bogus: 1 }],
    };
    const [old, sdk] = await both(config(), 'watcher_search', { query: 'q' });
    expect(old.isError).toBeFalsy();
    expect(sdk).toEqual({
      content: [
        {
          type: 'text',
          text: 'Error: search response did not match the expected shape',
        },
      ],
      isError: true,
    });
  });
});
