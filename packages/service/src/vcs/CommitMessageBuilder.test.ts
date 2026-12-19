/**
 * @module vcs/CommitMessageBuilder.test
 * CommitMessageBuilder with a generator source read at each commit (0.24.0 Design 10): no generator means the template and no diff read; a generator's message is used (prefixed for a reversion); a source or generator failure falls back to the template. Mocks git.
 */

import pino from 'pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { CommitMessageBuilder } from './CommitMessageBuilder';
import { runGit } from './runGit';

vi.mock('./runGit', () => ({
  runGit: vi.fn(() => Promise.resolve({ stdout: 'diff', stderr: '' })),
}));

const logger = pino({ level: 'silent' });

describe('CommitMessageBuilder with a source', () => {
  beforeEach(() => {
    vi.mocked(runGit).mockClear();
  });

  it('uses the template and reads no diff when the source gives no generator', async () => {
    const source = vi.fn(() => Promise.resolve(undefined));
    const builder = new CommitMessageBuilder('/r', logger, source);
    expect(await builder.buildCommitMessage(['a'], true, [])).toBe(
      'baseline: batch (1 files)',
    );
    expect(source).toHaveBeenCalledOnce();
    expect(runGit).not.toHaveBeenCalled();
  });

  it("uses the source's generator at each commit", async () => {
    const generate = vi.fn(() => Promise.resolve('Add a'));
    const builder = new CommitMessageBuilder('/r', logger, () =>
      Promise.resolve({ generate }),
    );
    expect(await builder.buildCommitMessage(['a'], false, [])).toBe('Add a');
    expect(
      await builder.buildCommitMessage(['a'], false, [
        { glob: 'g/**', commit: 'abcdef123', paths: ['a'] },
      ] as never),
    ).toBe('revert: g/** to abcdef1 — Add a');
    expect(generate).toHaveBeenCalledWith(['a'], 'diff\ndiff');
  });

  it('falls back to the template when the source fails', async () => {
    const builder = new CommitMessageBuilder('/r', logger, () =>
      Promise.reject(new Error('boom')),
    );
    expect(await builder.buildCommitMessage(['a'], true, [])).toBe(
      'baseline: batch (1 files)',
    );
  });
});
