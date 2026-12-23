/**
 * @module test/waitFor
 * Waiting in tests, with one limit for every wait. The limit decides how
 * long a wait that will never succeed takes to fail, so it is generous: on a
 * loaded machine real git, Qdrant and file events can take many seconds.
 * A timer in the code under test that is shorter than the limit can satisfy a
 * wait for the wrong reason: have the test set it beyond the limit.
 */

import { vi } from 'vitest';

/**
 * How long a test waits for something to happen (ms). Below the 30 s test
 * timeout of the shared preset, so that a wait that never succeeds reports
 * its own failure, not the test's timeout.
 */
const WAIT_TIMEOUT_MS = 20_000;

/**
 * Poll until `condition` holds.
 *
 * @param condition - The condition.
 * @param timeoutMs - Give up after this long.
 * @throws When the condition doesn't hold in time.
 */
export async function waitFor(
  condition: () => boolean | Promise<boolean>,
  timeoutMs = WAIT_TIMEOUT_MS,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await condition())) {
    if (Date.now() > deadline) throw new Error('waitFor timed out');
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/**
 * Retry `assertion` until it stops throwing: `vi.waitFor`, whose own limit is
 * only 1 s.
 *
 * @param assertion - The assertions to retry.
 * @returns What `assertion` returns.
 * @throws The last failure, when it still throws at the limit.
 */
export function eventually<T>(assertion: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(assertion, { timeout: WAIT_TIMEOUT_MS });
}
