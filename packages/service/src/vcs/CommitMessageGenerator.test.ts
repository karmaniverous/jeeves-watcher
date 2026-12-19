/**
 * @module vcs/CommitMessageGenerator.test
 * CommitMessageGenerator over a fake provider client: the prompt and diff truncation, the length cap, null on every failure (provider error, thrown error, no text), and the once-per-process missing-model warning naming the model and its config key. No network.
 */

import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import {
  CommitMessageCallError,
  type CommitMessageClient,
} from './commitMessage/client';
import { CommitMessageGenerator } from './CommitMessageGenerator';

const files = ['src/index.ts', 'src/util.ts'];
const diff = 'diff --git a/src/index.ts\n+console.log("hello")';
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
  it('sends the system prompt and the files and diff, and returns the trimmed text', async () => {
    const client = fakeClient(() => Promise.resolve('  Add logging \n'));
    const { logger } = spiedLogger();
    const generator = new CommitMessageGenerator(client, MODEL, logger);

    expect(await generator.generate(files, diff)).toBe('Add logging');
    const [system, user] = client.complete.mock.calls[0] as [string, string];
    expect(system).toContain('commit message generator');
    expect(user).toBe(`Files changed:\n${files.join('\n')}\n\nDiff:\n${diff}`);
  });

  it('truncates the diff to 4000 characters', async () => {
    const client = fakeClient(() => Promise.resolve('Update'));
    const generator = new CommitMessageGenerator(
      client,
      MODEL,
      spiedLogger().logger,
    );

    await generator.generate(files, 'X'.repeat(8000));
    const [, user] = client.complete.mock.calls[0] as [string, string];
    expect(user.endsWith(`Diff:\n${'X'.repeat(4000)}`)).toBe(true);
  });

  it('caps the message at 100 characters', async () => {
    const generator = new CommitMessageGenerator(
      fakeClient(() => Promise.resolve('A'.repeat(150))),
      MODEL,
      spiedLogger().logger,
    );
    expect(await generator.generate(files, diff)).toHaveLength(100);
  });

  it.each([undefined, '', '   '])(
    'returns null and warns when the reply has no text (%j)',
    async (text) => {
      const { logger, warn } = spiedLogger();
      const generator = new CommitMessageGenerator(
        fakeClient(() => Promise.resolve(text)),
        MODEL,
        logger,
      );
      expect(await generator.generate(files, diff)).toBeNull();
      expect(warn).toHaveBeenCalledWith(
        { model: MODEL.id },
        'Commit message provider returned no text content',
      );
    },
  );

  it('returns null and warns on every provider error that is not a 404', async () => {
    const { logger, warn } = spiedLogger();
    const generator = new CommitMessageGenerator(
      fakeClient(() =>
        Promise.reject(new CommitMessageCallError(429, 'Rate limited')),
      ),
      MODEL,
      logger,
    );

    expect(await generator.generate(files, diff)).toBeNull();
    expect(await generator.generate(files, diff)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledWith(
      { status: 429, body: 'Rate limited' },
      'Commit message provider returned an error',
    );
  });

  it('returns null and warns on any other thrown error', async () => {
    const { logger, warn } = spiedLogger();
    const generator = new CommitMessageGenerator(
      fakeClient(() => Promise.reject(new Error('signal timed out'))),
      MODEL,
      logger,
    );

    expect(await generator.generate(files, diff)).toBeNull();
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.anything() as unknown }),
      'Failed to generate AI commit message',
    );
  });

  it('warns once per process, naming model and config key, when the model answers 404', async () => {
    const { logger, warn, debug } = spiedLogger();
    const model = {
      id: 'arn:aws:bedrock:us-east-1:123456789012:application-inference-profile/gone',
      configKey: 'vcs.commitMessage.inferenceProfileArn',
    };
    const client = fakeClient(() =>
      Promise.reject(new CommitMessageCallError(404, 'not found')),
    );
    const first = new CommitMessageGenerator(client, model, logger);
    // A second root's generator shares the per-process report.
    const second = new CommitMessageGenerator(client, model, logger);

    expect(await first.generate(files, diff)).toBeNull();
    expect(await first.generate(files, diff)).toBeNull();
    expect(await second.generate(files, diff)).toBeNull();

    expect(warn).toHaveBeenCalledOnce();
    const [fields, message] = warn.mock.calls[0] as unknown as [
      Record<string, unknown>,
      string,
    ];
    expect(fields).toMatchObject({
      model: model.id,
      configKey: model.configKey,
      status: 404,
      body: 'not found',
    });
    expect(message).toContain(model.id);
    expect(message).toContain(model.configKey);
    expect(debug).toHaveBeenCalledTimes(2);
  });

  it('reports a 404 separately for each model', async () => {
    const { logger, warn } = spiedLogger();
    const client = fakeClient(() =>
      Promise.reject(new CommitMessageCallError(404, '')),
    );
    for (const id of ['claude-gone-a', 'claude-gone-b']) {
      const generator = new CommitMessageGenerator(
        client,
        { id, configKey: MODEL.configKey },
        logger,
      );
      expect(await generator.generate(files, diff)).toBeNull();
    }
    expect(warn).toHaveBeenCalledTimes(2);
  });
});
