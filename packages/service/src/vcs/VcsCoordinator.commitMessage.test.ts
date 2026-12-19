/**
 * @module vcs/VcsCoordinator.commitMessage.test
 * VcsCoordinator commit message wiring (0.24.0 Design 10): each root's manager gets a source that reads `vcs.commitMessage` from the live config at each commit, so a reload applies at the next commit; without the section the core default provider and model apply. Mocks the manager and the generator factory; no git, no network.
 */

import { VCS_DEFAULTS } from '@karmaniverous/jeeves-watcher-core';
import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { JeevesWatcherConfig } from '../config/types';
import { buildCommitMessageGenerator } from './commitMessage/buildGenerator';
import type { CommitMessageSource } from './commitMessage/source';
import { VcsCoordinator } from './VcsCoordinator';
import { VcsManager } from './VcsManager';

vi.mock('./VcsManager', () => ({ VcsManager: vi.fn() }));
vi.mock('./commitMessage/buildGenerator', () => ({
  buildCommitMessageGenerator: vi.fn(() => Promise.resolve(undefined)),
}));

const logger = pino({ level: 'silent' });

/** A one-root VCS config with the given `vcs` overrides. */
function config(vcs: Record<string, unknown>): JeevesWatcherConfig {
  return {
    vcs: { enabled: true, ...vcs },
    watch: { paths: ['/repo/root/**/*.md'], ignored: [] },
  } as unknown as JeevesWatcherConfig;
}

/** The commit-message source the coordinator gave the one manager. */
function sourceOfManager(): CommitMessageSource {
  return vi.mocked(VcsManager).mock.calls[0][3] as CommitMessageSource;
}

describe('VcsCoordinator commit message generator', () => {
  beforeEach(() => {
    vi.mocked(VcsManager).mockClear();
    vi.mocked(buildCommitMessageGenerator).mockClear();
  });

  it('uses the core default provider and model when commitMessage is unset', async () => {
    new VcsCoordinator(config({}), logger);
    await sourceOfManager()();

    expect(buildCommitMessageGenerator).toHaveBeenCalledOnce();
    const [settings] = vi.mocked(buildCommitMessageGenerator).mock.calls[0];
    expect(settings.provider).toBe(VCS_DEFAULTS.commitMessage.provider);
    expect(settings.model).toBe('claude-haiku-5-5');
    expect(settings.maxTokens).toBe(1024);
  });

  it('reads the live config at each commit, not the construction config', async () => {
    let live = config({ commitMessage: { model: 'claude-custom' } });
    new VcsCoordinator(live, logger, () => live);
    const source = sourceOfManager();

    await source();
    live = config({
      commitMessage: {
        provider: 'bedrock',
        model: 'us.anthropic.claude-haiku-5-5',
      },
    });
    await source();

    const calls = vi.mocked(buildCommitMessageGenerator).mock.calls;
    expect(calls.map(([s]) => [s.provider, s.model])).toEqual([
      ['anthropic', 'claude-custom'],
      ['bedrock', 'us.anthropic.claude-haiku-5-5'],
    ]);
  });
});
