import { readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../test/stub';
import { createLogger, flushLogger } from './index';

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'logger-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 100,
  });
});

/** Close a file logger's destination and wait for it. */
async function close(logger: pino.Logger): Promise<void> {
  const stream = stub<Record<symbol, unknown>>(logger)[
    pino.symbols.streamSym
  ] as (NodeJS.EventEmitter & { end: () => void }) | undefined;
  if (!stream) return;
  await new Promise<void>((resolve) => {
    stream.once('close', () => {
      resolve();
    });
    stream.end();
  });
}

/** Log `count` lines of about 100 bytes and flush. */
async function writeLines(logger: pino.Logger, count: number): Promise<void> {
  for (let i = 0; i < count; i++) logger.info({ i }, 'x'.repeat(60));
  logger.flush();
  // pino-roll checks the size after each write; let its stat calls run.
  await new Promise((resolve) => setTimeout(resolve, 200));
}

/** Log files in the folder (excluding anything else). */
async function logFiles(): Promise<string[]> {
  return (await readdir(dir)).filter((name) => name.endsWith('.log')).sort();
}

describe('createLogger', () => {
  it(
    'keeps maxFiles: 2 rotated files besides the active one across three restarts and three rotations',
    {
      meta: {
        harm: 'outage',
        catches: 'Old log files are never deleted, so the disk fills up.',
      },
    },
    async () => {
      const file = join(dir, 'watcher.log');
      await writeFile(join(dir, 'unrelated.txt'), 'keep me');
      // Other *.log files in the folder are not pino-roll's to prune.
      for (const other of ['other.log', 'watcher-stderr.log']) {
        await writeFile(join(dir, other), 'keep me');
      }
      for (let restart = 0; restart < 3; restart++) {
        const logger = await createLogger({
          level: 'info',
          file,
          rotation: { maxSize: '1k', maxFiles: 2 },
        });
        for (let rotation = 0; rotation < 3; rotation++) {
          await writeLines(logger, 15);
        }
        await close(logger);
      }

      // D184: maxFiles rotated files plus the active one remain after a roll.
      const rolled = (await logFiles()).filter((name) =>
        /^watcher\.\d{4}-\d{2}-\d{2}\.\d+\.log$/.test(name),
      );
      expect(rolled).toHaveLength(2 + 1);
      expect(await logFiles()).not.toContain('watcher.log');
      for (const other of [
        'unrelated.txt',
        'other.log',
        'watcher-stderr.log',
      ]) {
        expect(await readFile(join(dir, other), 'utf8')).toBe('keep me');
      }
    },
  );
});

describe('flushLogger', () => {
  it(
    'writes buffered lines before returning (process.exit follows)',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'The log line that says why the service stopped is never written.',
      },
    },
    async () => {
      const logger = await createLogger({
        level: 'info',
        file: join(dir, 'watcher.log'),
      });
      // While one write is in flight, later lines wait in SonicBoom's buffer.
      for (let i = 0; i < 2000; i++) logger.info('x'.repeat(512));
      logger.info('flushed-before-exit');

      flushLogger(logger);

      const [active] = readdirSync(dir).filter((n) => n.endsWith('.log'));
      expect(readFileSync(join(dir, active), 'utf8')).toContain(
        'flushed-before-exit',
      );
      await close(logger);
    },
  );
});

describe('log file errors', () => {
  it(
    'reports a destination error on stderr instead of crashing',
    {
      meta: {
        harm: 'outage',
        catches: 'A log file that cannot be written stops the service.',
      },
    },
    async () => {
      const stderr = vi
        .spyOn(process.stderr, 'write')
        .mockImplementation(() => true);
      const logger = await createLogger({
        level: 'info',
        file: join(dir, 'watcher.log'),
      });
      const stream =
        stub<Record<symbol, NodeJS.EventEmitter>>(logger)[
          pino.symbols.streamSym
        ];

      stream.emit('error', new Error('ENOSPC: no space left'));

      expect(stderr).toHaveBeenCalledWith(
        'Log file error: ENOSPC: no space left\n',
      );
      stderr.mockRestore();
      await close(logger);
    },
  );
});
