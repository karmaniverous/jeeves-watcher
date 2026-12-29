import pino from 'pino';
import { describe, expect, it, vi } from 'vitest';

import {
  EmbeddingHealth,
  type EmbeddingTransition,
  FAILING_MIN_MS,
} from './EmbeddingHealth';

const START = Date.parse('2026-11-04T00:00:00.000Z');

/** A provider whose outcome the test controls, and a clock. */
function setup(backoffUntilMs?: number) {
  let now = START;
  let failing = false;
  const transitions: EmbeddingTransition[] = [];
  const logger = pino({ level: 'silent' });
  const error = vi.spyOn(logger, 'error');
  const info = vi.spyOn(logger, 'info');
  const inner = {
    dimensions: 3,
    backoffUntilMs,
    embed: vi.fn((texts: string[]) =>
      failing
        ? Promise.reject(
            new Error('Gemini API error 503: secret provider text'),
          )
        : Promise.resolve(texts.map(() => [0, 0, 0])),
    ),
  };
  const health = new EmbeddingHealth(inner, {
    logger,
    now: () => now,
    onTransition: (t) => transitions.push(t),
  });
  return {
    health,
    inner,
    transitions,
    error,
    info,
    advance: (ms: number) => {
      now += ms;
    },
    setFailing: (value: boolean) => {
      failing = value;
    },
    call: () => health.embed(['x']).catch(() => undefined),
  };
}

describe('EmbeddingHealth', () => {
  it(
    'a 2-minute outage alerts exactly once failed and once recovered',
    {
      meta: {
        harm: 'silent-failure',
        catches: 'An embedding outage never raises an alert.',
      },
    },
    async () => {
      const t = setup();
      await t.call();
      t.setFailing(true);
      for (let second = 0; second < 120; second++) {
        await Promise.all(Array.from({ length: 5 }, () => t.call()));
        t.advance(1000);
      }
      t.setFailing(false);
      await t.call();
      await t.call();
      expect(t.transitions.map((x) => x.event)).toEqual([
        'embedding_failed',
        'embedding_recovered',
      ]);
      const [failed, recovered] = t.transitions;
      expect(failed.failingSince).toBe(
        new Date(START + FAILING_MIN_MS).toISOString(),
      );
      expect(failed.lastError).toEqual({ at: failed.at, code: 'http_503' });
      expect(recovered.failingSince).toBe(failed.failingSince);
      expect(recovered.at).toBe(new Date(START + 120_000).toISOString());
      expect(t.info).toHaveBeenCalledWith(
        { failingSince: failed.failingSince },
        'Embedding provider recovered',
      );
      const snap = t.health.snapshot();
      expect(snap.state).toBe('ok');
      expect(snap.failingSince).toBeNull();
      // Health shows the code only, never the provider's text.
      expect(JSON.stringify(snap)).not.toContain('secret');
    },
  );
});
