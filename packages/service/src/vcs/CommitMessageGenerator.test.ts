import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { type CommitMessageClient } from './commitMessage/client';
import { CommitMessageGenerator } from './CommitMessageGenerator';

const files = ['src/index.ts', 'src/util.ts'];
const MODEL = { id: 'claude-haiku-5-5', configKey: 'vcs.commitMessage.model' };

/** A client whose `complete` is a mock. */
function fakeClient(
  complete: CommitMessageClient['complete'],
): CommitMessageClient & { complete: ReturnType<typeof vi.fn> } {
  return { complete: vi.fn(complete) };
}

/** A silent logger with spied `warn` and `debug`. */
function spiedLogger() {
  const logger = pino({ level: 'silent' });
  return {
    logger,
    warn: vi.spyOn(logger, 'warn'),
    debug: vi.spyOn(logger, 'debug'),
  };
}

describe('CommitMessageGenerator', () => {
  it(
    'truncates the diff to 4000 characters',
    {
      meta: {
        harm: 'money',
        catches: 'A large change sends its whole diff to the model.',
      },
    },
    async () => {
      const client = fakeClient(() => Promise.resolve('Update'));
      const generator = new CommitMessageGenerator(
        client,
        MODEL,
        spiedLogger().logger,
      );

      await generator.generate(files, 'X'.repeat(8000));
      const [, user] = client.complete.mock.calls[0] as [string, string];
      expect(user.endsWith(`Diff:\n${'X'.repeat(4000)}`)).toBe(true);
    },
  );
});
