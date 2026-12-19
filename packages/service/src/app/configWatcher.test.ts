/**
 * @module app/configWatcher.test
 * ConfigWatcher.stop calls onStop first, so a reload still waiting is dropped before the app shuts down.
 */

import { describe, expect, it, vi } from 'vitest';

import { createMockLogger } from '../test/parcelStub';
import { ConfigWatcher } from './configWatcher';

describe('ConfigWatcher', () => {
  it('calls onStop when stopped', async () => {
    const onStop = vi.fn();
    const watcher = new ConfigWatcher({
      configPath: '/c.json',
      enabled: false,
      debounceMs: 10,
      logger: createMockLogger() as never,
      onChange: vi.fn(),
      onStop,
    });
    await watcher.stop();
    expect(onStop).toHaveBeenCalledOnce();
  });
});
