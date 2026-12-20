/**
 * @module api/vcsExclude.test
 * Tests for the `POST /vcs/exclude` request and response schemas (#320): `userConfirmed` and `dryRun` in the request, an old `confirm` dropped, and a response that is the written exclusion or the `dryRun` preview, never 0.22.0's `confirmRequired` reply.
 */

import { describe, expect, it } from 'vitest';

import { vcsExcludeRequestSchema, vcsExcludeResponseSchema } from './vcs';

describe('vcsExcludeRequestSchema', () => {
  it('keeps userConfirmed and dryRun', () => {
    expect(
      vcsExcludeRequestSchema.parse({
        glob: 'a/**',
        userConfirmed: true,
        dryRun: true,
      }),
    ).toEqual({ glob: 'a/**', userConfirmed: true, dryRun: true });
  });

  it("drops an old caller's confirm like any unknown key", () => {
    expect(
      vcsExcludeRequestSchema.parse({ glob: 'a/**', confirm: true }),
    ).toEqual({ glob: 'a/**' });
  });
});

describe('vcsExcludeResponseSchema', () => {
  it.each([
    [
      'the written exclusion',
      { ok: true, file: 'f', action: 'added', untracked: 3 },
    ],
    ['the dryRun preview', { dryRun: true, untracked: 101 }],
  ])('accepts %s', (_name, body) => {
    expect(vcsExcludeResponseSchema.safeParse(body).success).toBe(true);
  });

  it.each([
    [
      'the retired confirmRequired reply',
      { confirmRequired: true, untracked: 101 },
    ],
    ['a preview with dryRun false', { dryRun: false, untracked: 1 }],
  ])('refuses %s', (_name, body) => {
    expect(vcsExcludeResponseSchema.safeParse(body).success).toBe(false);
  });
});
