import { afterEach, describe, expect, it, vi } from 'vitest';

import { createCatalogTools } from './catalogTools.js';
import { createWatcherComponent } from './watcherComponent.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('watcher_exclude_vcs_path', () => {
  it(
    'sends dryRun and userConfirmed as given',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'The preview an agent asks for takes the files out of version control instead.',
      },
    },
    async () => {
      const fetchMock = vi.fn<
        (url: string, init: { body: string }) => Promise<Response>
      >(() => Promise.resolve(Response.json({ dryRun: true, untracked: 3 })));
      vi.stubGlobal('fetch', fetchMock);
      const params = {
        glob: '/r/drafts/**',
        userConfirmed: false,
        dryRun: true,
      };
      const tools = createCatalogTools(
        { pluginConfig: {}, registerTool: () => undefined },
        createWatcherComponent('0.0.0-test'),
      );

      await tools.get('watcher_exclude_vcs_path')!.execute('id', params);

      const [, init] = fetchMock.mock.calls[0];
      expect(JSON.parse(init.body)).toEqual(params);
    },
  );
});
