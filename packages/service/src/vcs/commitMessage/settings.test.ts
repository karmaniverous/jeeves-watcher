/**
 * @module vcs/commitMessage/settings.test
 * A root's commit-message settings: core defaults, the root-level section, a root's own override (matched by its resolved root), and optional keys left out when unset. Pure.
 */

import { VCS_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import { describe, expect, it } from 'vitest';

import type { JeevesWatcherConfig } from '../../config/types';
import { watchRootOf } from '../maxFileBytes';
import { resolveCommitMessageSettings } from './settings';

/** A config with these watch paths and `vcs` section. */
function config(
  paths: unknown[],
  vcs: Record<string, unknown> = {},
): JeevesWatcherConfig {
  return {
    vcs: { enabled: true, ...vcs },
    watch: { paths, ignored: [] },
  } as unknown as JeevesWatcherConfig;
}

const ROOT_A = watchRootOf('/repo/a/**/*.md');

describe('resolveCommitMessageSettings', () => {
  it('fills the core defaults when no section is set', () => {
    expect(
      resolveCommitMessageSettings(config(['/repo/a/**/*.md']), ROOT_A),
    ).toEqual({
      enabled: true,
      provider: VCS_DEFAULTS.commitMessage.provider,
      model: VCS_DEFAULTS.commitMessage.model,
      maxTokens: 1024,
    });
  });

  it('reads the root-level section, every key', () => {
    const section = {
      enabled: false,
      provider: 'bedrock',
      model: 'us.anthropic.claude-haiku-5-5',
      region: 'us-east-1',
      inferenceProfileArn: 'arn:aws:bedrock:us-east-1:123456789012:x/y',
      maxTokens: 64,
      requestFields: { thinking: { type: 'disabled' } },
      apiKey: 'ignored',
    };
    expect(
      resolveCommitMessageSettings(
        config(['/repo/a/**/*.md'], { commitMessage: section }),
        ROOT_A,
      ),
    ).toEqual(section);
  });

  it("prefers the root's own override, for that root only", () => {
    const cfg = config(
      [
        '/repo/b/**/*.md',
        {
          path: '/repo/a/**/*.md',
          vcs: { commitMessage: { model: 'root-a' } },
        },
      ],
      { commitMessage: { model: 'top' } },
    );
    expect(resolveCommitMessageSettings(cfg, ROOT_A).model).toBe('root-a');
    expect(
      resolveCommitMessageSettings(cfg, watchRootOf('/repo/b/**/*.md')).model,
    ).toBe('top');
  });

  it('finds the override on any entry of the root, not only the first', () => {
    const cfg = config(
      [
        { path: '/repo/a/**/*.md', vcs: { maxFileBytes: 5 } },
        { path: '/repo/a/**/*.txt', vcs: { commitMessage: { model: 'txt' } } },
      ],
      { commitMessage: { model: 'top' } },
    );
    expect(resolveCommitMessageSettings(cfg, ROOT_A).model).toBe('txt');
  });
});
