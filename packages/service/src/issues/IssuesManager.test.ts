import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import pino from 'pino';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { IssuesManager } from './IssuesManager';
import { issueRecordSchema } from './types';

describe('IssuesManager', () => {
  let tempDir: string;
  let manager: IssuesManager;
  const logger = pino({ level: 'silent' });

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'issues-test-'));
    manager = new IssuesManager(tempDir, logger);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it(
    'persists across instances',
    {
      meta: {
        harm: 'silent-failure',
        catches:
          'Recorded failures are gone after a restart, so nobody retries them.',
      },
    },
    () => {
      manager.record('test.md', 'type_collision', 'Type mismatch', {
        property: 'status',
        rules: ['rule-a', 'rule-b'],
        types: ['string', 'integer'],
      });
      const manager2 = new IssuesManager(tempDir, logger);
      const issues = manager2.getAll()['test.md']!;
      expect(issues[0].rules).toEqual(['rule-a', 'rule-b']);
      expect(issues[0].types).toEqual(['string', 'integer']);
    },
  );

  describe('processing failure issues (#255)', () => {
    it(
      'loads a legacy (pre-0.20.0) issues.json and its records still parse',
      {
        meta: {
          harm: 'broken-upgrade',
          catches:
            'A list of issues from an older release stops the service or is lost.',
        },
      },
      () => {
        const legacy = {
          'old.md': [
            {
              type: 'type_collision',
              property: 'status',
              rules: ['r1', 'r2'],
              types: ['string', 'integer'],
              message: 'Type collision',
              timestamp: 1760000000,
            },
            {
              type: 'interpolation_error',
              rule: 'r3',
              message: 'missing var',
              timestamp: '2026-01-01T00:00:00Z',
            },
          ],
        };
        writeFileSync(join(tempDir, 'issues.json'), JSON.stringify(legacy));
        const loaded = new IssuesManager(tempDir, logger).get('old.md')!;
        expect(loaded.map((i) => issueRecordSchema.parse(i))).toEqual(
          legacy['old.md'],
        );
      },
    );
  });
});
