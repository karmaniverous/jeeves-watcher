/**
 * @module vcs/commitMessage/source.test
 * A root's generator source: settings read from the live config at each call, a generator built only when they change (so a reload applies at the next commit), the same generator reused otherwise. Fake factory, no I/O.
 */

import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../../config/types';
import type { CommitMessageWriter } from '../CommitMessageGenerator';
import { watchRootOf } from '../maxFileBytes';
import { createCommitMessageSource } from './source';

/** A config with this root-level commitMessage section. */
function config(commitMessage?: Record<string, unknown>): JeevesWatcherConfig {
  return {
    vcs: { enabled: true, ...(commitMessage ? { commitMessage } : {}) },
    watch: { paths: ['/repo/a/**/*.md'], ignored: [] },
  } as unknown as JeevesWatcherConfig;
}

describe('createCommitMessageSource', () => {
  it('builds once per distinct setting, from the live config', async () => {
    let live = config();
    const build = vi.fn((settings: { model: string }) =>
      Promise.resolve<CommitMessageWriter>({
        generate: () => Promise.resolve(settings.model),
      }),
    );
    const logger = pino({ level: 'silent' });
    const source = createCommitMessageSource(
      () => live,
      watchRootOf('/repo/a/**/*.md'),
      logger,
      build,
    );

    const first = await source();
    expect(await source()).toBe(first);
    expect(build).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ model: 'claude-haiku-5-5', maxTokens: 1024 }),
      logger,
    );

    live = config({ model: 'claude-opus-5-5' });
    const second = await source();
    expect(second).not.toBe(first);
    expect(await second?.generate([], '')).toBe('claude-opus-5-5');
    expect(build).toHaveBeenCalledTimes(2);

    // An equal config object is the same setting.
    live = config({ model: 'claude-opus-5-5' });
    expect(await source()).toBe(second);
    expect(build).toHaveBeenCalledTimes(2);
  });
});
