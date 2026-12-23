/**
 * @module app/configWatchWiring.test
 * oneAtATime runs reloads serially, coalescing calls made meanwhile into one later run, surviving a failed run, and running nothing once cancelled. startConfigWatch: no watcher without a config path (logged at debug) or when `configWatch.enabled` is false; the watcher's stop cancels a waiting reload (ConfigWatcher mocked).
 */

import type pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { eventually } from '../test/waitFor';
import { ConfigWatcher } from './configWatcher';
import { oneAtATime, startConfigWatch } from './configWatchWiring';

vi.mock('./configWatcher', () => ({
  ConfigWatcher: vi.fn(function (this: { start: () => void }) {
    this.start = vi.fn();
  }),
}));

/** The options the last ConfigWatcher was built with. */
function watcherOptions(): {
  onChange: () => Promise<void>;
  onStop: () => void;
} {
  const calls = vi.mocked(ConfigWatcher).mock.calls;
  return calls[calls.length - 1][0] as never;
}

function logger() {
  return { debug: vi.fn() };
}

const config = (enabled?: boolean) =>
  ({ configWatch: { enabled } }) as unknown as JeevesWatcherConfig;

describe('startConfigWatch', () => {
  it('starts nothing without a config path and says so at debug', () => {
    const log = logger();
    const onChange = vi.fn();
    expect(
      startConfigWatch(config(true), undefined, log as never, onChange),
    ).toBeUndefined();
    expect(log.debug).toHaveBeenCalledOnce();
  });

  it('starts nothing when config watch is disabled', () => {
    const log = logger();
    expect(
      startConfigWatch(
        config(false),
        '/cfg/config.json',
        log as unknown as pino.Logger,
        vi.fn(),
      ),
    ).toBeUndefined();
    expect(log.debug).not.toHaveBeenCalled();
  });

  it('wires the watcher stop to cancel a reload waiting behind the running one', async () => {
    let release: () => void = () => undefined;
    const reload = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    startConfigWatch(
      config(true),
      '/cfg/config.json',
      logger() as unknown as pino.Logger,
      reload,
    );
    const { onChange, onStop } = watcherOptions();
    const first = onChange();
    void onChange();
    onStop();
    release();
    await first;
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('oneAtATime', () => {
  it('runs one call at a time and coalesces the calls made meanwhile into one run', async () => {
    const releases: (() => void)[] = [];
    let running = 0;
    let most = 0;
    const fn = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          running += 1;
          most = Math.max(most, running);
          releases.push(() => {
            running -= 1;
            resolve();
          });
        }),
    );
    const serial = oneAtATime(fn).run;
    const first = serial();
    void serial();
    const third = serial();
    expect(fn).toHaveBeenCalledOnce();
    releases[0]();
    await eventually(() => {
      expect(fn).toHaveBeenCalledTimes(2);
    });
    releases[1]();
    await Promise.all([first, third]);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(most).toBe(1);
    const later = serial();
    expect(fn).toHaveBeenCalledTimes(3);
    releases[2]();
    await later;
  });

  it('keeps going after a failed run', async () => {
    const fn = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('bad config'))
      .mockResolvedValue(undefined);
    const serial = oneAtATime(fn).run;
    await expect(serial()).resolves.toBeUndefined();
    await serial();
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('drops a waiting run once cancelled, and runs nothing after', async () => {
    let release: () => void = () => undefined;
    const fn = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const { run, cancel } = oneAtATime(fn);
    const first = run();
    void run();
    cancel();
    release();
    await first;
    await run();
    expect(fn).toHaveBeenCalledOnce();
  });
});
