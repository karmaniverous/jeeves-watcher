import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { stub } from '../stub';
import { QDRANT_VERSION, type QdrantAsset } from './assets';
import { type DownloadDeps, ensureQdrantBinary } from './download';

const sha256 = (data: Uint8Array) =>
  createHash('sha256').update(data).digest('hex');

const ARCHIVE = new TextEncoder().encode('pretend archive');
const BINARY = new TextEncoder().encode('pretend qdrant executable');

const ASSET: QdrantAsset = {
  name: 'qdrant-test.tar.gz',
  sha256: sha256(ARCHIVE),
  binaryName: 'qdrant-test',
  binarySha256: sha256(BINARY),
};

interface FakeOptions {
  status?: number;
  archive?: Uint8Array;
  /** Whether extraction produces the executable. */
  extracts?: boolean;
  /** `--version` output. */
  version?: string;
}

/** Injected I/O: a fake release download and a fake `tar` / `--version`. */
function fakeDeps(options: FakeOptions = {}) {
  const { status = 200, archive = ARCHIVE, extracts = true } = options;
  const version = options.version ?? `qdrant ${QDRANT_VERSION}`;
  const fetch = vi.fn<(url: string) => Promise<Response>>(() =>
    Promise.resolve(new Response(status === 200 ? archive : null, { status })),
  );
  const execFile = vi.fn<DownloadDeps['execFile']>(async (_file, args) => {
    if (args[0] === '-xf') {
      if (extracts) await writeFile(join(args[3], ASSET.binaryName), BINARY);
      return { stdout: '' };
    }
    return { stdout: `${version}\n` };
  });
  const deps: DownloadDeps = {
    fetch: stub<typeof globalThis.fetch>(fetch),
    execFile,
    asset: ASSET,
  };
  const extractions = () =>
    execFile.mock.calls.filter(([, args]) => args[0] === '-xf').length;
  return { deps, fetch, execFile, extractions };
}

describe('ensureQdrantBinary', () => {
  let root: string;
  let cacheDir: string;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'jeeves-watcher-provision-'));
    cacheDir = join(root, QDRANT_VERSION);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  /** No stage directory is left next to the cache. */
  async function expectNoStage(): Promise<void> {
    const entries = await readdir(root);
    expect(entries.filter((e) => e.includes('.stage-'))).toEqual([]);
  }

  it(
    'checks the archive digest before extracting anything',
    {
      meta: {
        harm: 'access',
        catches:
          "A Qdrant download that was tampered with is run on the developer's machine.",
      },
    },
    async () => {
      const { deps, extractions } = fakeDeps({
        archive: new TextEncoder().encode('tampered archive'),
      });
      await expect(ensureQdrantBinary(cacheDir, deps)).rejects.toThrow(
        /Qdrant archive SHA-256 mismatch/,
      );
      expect(extractions()).toBe(0);
      expect(existsSync(cacheDir)).toBe(false);
      await expectNoStage();
    },
  );
});
