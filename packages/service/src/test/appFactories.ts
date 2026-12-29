/**
 * @module test/appFactories
 * Factories for tests that start the whole app: the vector store, processor, file watcher and API server are stubs that start and stop at once. No I/O.
 */

import { vi } from 'vitest';

import type { JeevesWatcherFactories } from '../app/factories';
import { stub } from './stub';

/** An API server that listens and closes at once. */
export const stubApiServer = (): ReturnType<
  JeevesWatcherFactories['createApiServer']
> =>
  stub({
    listen: vi.fn().mockResolvedValue(''),
    close: vi.fn().mockResolvedValue(undefined),
  });

/** A vector store that is ready at once. */
const stubVectorStore: JeevesWatcherFactories['createVectorStoreClient'] = () =>
  stub({
    ensureCollection: vi.fn().mockResolvedValue(undefined),
    ensureTextIndex: vi.fn().mockResolvedValue(undefined),
  });

/**
 * The factories of an app without a Qdrant, a processor or an API.
 *
 * @param overrides - Factories the test provides itself.
 * @returns The factories.
 */
export function stubFactories(
  overrides: Partial<JeevesWatcherFactories> = {},
): Partial<JeevesWatcherFactories> {
  return {
    createVectorStoreClient: stubVectorStore,
    createDocumentProcessor: () =>
      stub({
        processFile: vi.fn().mockResolvedValue(undefined),
        updateRules: vi.fn(),
        sourceOperations: () => stub({ process: vi.fn() }),
      }),
    createFileSystemWatcher: () =>
      stub({
        start: vi.fn().mockResolvedValue(undefined),
        stop: vi.fn().mockResolvedValue(undefined),
      }),
    createApiServer: stubApiServer,
    ...overrides,
  };
}
