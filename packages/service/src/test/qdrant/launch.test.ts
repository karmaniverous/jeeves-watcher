/**
 * @module test/qdrant/launch.test
 * Tests for the pure launch settings of both provisioning paths: the release binary's child environment and the Docker run arguments.
 */

import { join, resolve, toNamespacedPath } from 'node:path';

import { describe, expect, it } from 'vitest';

import { qdrantChildEnv } from './binary';
import {
  dockerRunArgs,
  OWNER_LABEL,
  QDRANT_IMAGE,
  staleContainers,
} from './docker';
import { TEST_QDRANT_SETTINGS } from './settings';

describe('qdrantChildEnv', () => {
  const dir = join('tmp', 'q');
  const env = qdrantChildEnv(dir, 51000, 51001);

  it('binds loopback on the given ports', () => {
    expect(env.QDRANT__SERVICE__HOST).toBe('127.0.0.1');
    expect(env.QDRANT__SERVICE__HTTP_PORT).toBe('51000');
    expect(env.QDRANT__SERVICE__GRPC_PORT).toBe('51001');
  });

  it('keeps all state inside the temp dir', () => {
    const inDir = (leaf: string) => toNamespacedPath(join(dir, leaf));
    expect(env.QDRANT__STORAGE__STORAGE_PATH).toBe(inDir('storage'));
    expect(env.QDRANT__STORAGE__SNAPSHOTS_PATH).toBe(inDir('snapshots'));
    expect(env.QDRANT__STORAGE__TEMP_PATH).toBe(inDir('tmp'));
  });

  it('gives Qdrant the shared test settings', () => {
    expect(env).toMatchObject(TEST_QDRANT_SETTINGS);
  });

  it('drops inherited QDRANT__* settings but keeps the rest', () => {
    const inherited = qdrantChildEnv(dir, 51000, 51001, {
      PATH: '/bin',
      QDRANT__SERVICE__API_KEY: 'from-shell',
      qdrant__storage__wal__wal_capacity_mb: '1',
      QDRANT__STORAGE__STORAGE_PATH: '/var/lib/qdrant',
    });
    expect(inherited.PATH).toBe('/bin');
    expect(inherited.QDRANT__SERVICE__API_KEY).toBeUndefined();
    expect(inherited.qdrant__storage__wal__wal_capacity_mb).toBeUndefined();
    expect(inherited.QDRANT__STORAGE__STORAGE_PATH).toBe(
      toNamespacedPath(join(dir, 'storage')),
    );
  });

  it.runIf(process.platform === 'win32')(
    'uses long-path-safe (namespaced) storage paths on Windows',
    () => {
      expect(env.QDRANT__STORAGE__STORAGE_PATH).toBe(
        `\\\\?\\${resolve(dir, 'storage')}`,
      );
    },
  );
});

describe('dockerRunArgs', () => {
  it('gives Qdrant the shared test settings', () => {
    const args = dockerRunArgs();
    for (const [name, value] of Object.entries(TEST_QDRANT_SETTINGS)) {
      expect(args[args.indexOf(`${name}=${value}`) - 1]).toBe('-e');
    }
  });

  it('runs the pinned image detached, removed, on a random loopback port', () => {
    expect(QDRANT_IMAGE).toBe('qdrant/qdrant:v1.19.1');
    const args = dockerRunArgs();
    expect(args.slice(0, 3)).toEqual(['run', '--rm', '-d']);
    expect(args).toContain('127.0.0.1::6333');
    expect(args.at(-1)).toBe(QDRANT_IMAGE);
  });

  it('labels the container with its owner', () => {
    const args = dockerRunArgs(QDRANT_IMAGE, 'host-a:123');
    expect(args).toContain(`${OWNER_LABEL}=host-a:123`);
    expect(args[args.indexOf(`${OWNER_LABEL}=host-a:123`) - 1]).toBe('--label');
  });
});

describe('staleContainers', () => {
  const listing = [
    'dead1\thost-a:100',
    'live1\thost-a:200',
    'other\thost-b:100',
    'nolabel\t',
    'weird\thost-a:x',
    '',
  ].join('\n');

  it('sweeps only containers of dead processes on this host', () => {
    expect(staleContainers(listing, 'host-a', (pid) => pid === 200)).toEqual([
      'dead1',
    ]);
  });

  it('keeps everything when every owner is alive', () => {
    expect(staleContainers(listing, 'host-a', () => true)).toEqual([]);
  });
});
