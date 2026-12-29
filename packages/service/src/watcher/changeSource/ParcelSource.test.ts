import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { createMockLogger, stubParcel, stubSink } from '../../test/parcelStub';
import { stub } from '../../test/stub';
import { ParcelSource } from './ParcelSource';

const R1 = join('/srv', 'r1');
/** A real state dir: the rebuild creates the sentinel directory in it. */
const STATE = mkdtempSync(join(tmpdir(), 'parcel-source-state-'));

describe('ParcelSource', () => {
  let parcel: ReturnType<typeof stubParcel>;
  let sink: ReturnType<typeof stubSink>;
  let logger: ReturnType<typeof createMockLogger>;
  let missing: Set<string>;

  const lstat = (path: string) =>
    missing.has(path)
      ? Promise.reject(Object.assign(new Error('gone'), { code: 'ENOENT' }))
      : Promise.resolve({});

  function source(platform: NodeJS.Platform = 'linux', ignored: string[] = []) {
    return new ParcelSource({
      parcel: parcel.parcel,
      ignored,
      stateDir: STATE,
      logger: stub(logger),
      platform,
      lstat,
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    parcel = stubParcel();
    sink = stubSink();
    logger = createMockLogger();
    missing = new Set();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(() => {
    rmSync(STATE, { recursive: true, force: true });
  });

  it(
    'never throws into parcel; logs root and batch size; next batch still handled',
    {
      meta: {
        harm: 'outage',
        catches: 'An error while handling a change stops the service.',
      },
    },
    async () => {
      await source().start([R1], [], sink);
      sink.rawEvents.mockImplementationOnce(() => {
        throw new Error('handler bug');
      });
      const batch = [{ path: join(R1, 'a.md'), type: 'create' as const }];
      expect(() => {
        parcel.latest(R1).callback(null, batch);
      }).not.toThrow();
      expect(logger.error).toHaveBeenCalledWith(
        expect.objectContaining({ root: R1, events: 1 }),
        expect.any(String),
      );
      parcel.latest(R1).callback(null, batch);
      expect(sink.rawEvents).toHaveBeenCalledTimes(2);
    },
  );
});
