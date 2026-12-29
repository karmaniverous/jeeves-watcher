/**
 * @module test/harness/service
 * Service integration harness: real Qdrant (throwaway `jeeves_watcher_it_*` collection, startup ensureCollection incl. payload indexes, waiting for the system-index builds) + real processor (rule templates, global schemas, production source retriever and queue wiring, counted mock embeddings) + the real Fastify API, optionally on 127.0.0.1.
 * Setup failures roll back: the collection is dropped and state removed before the error propagates.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { PayloadIndexConfig } from '@karmaniverous/jeeves-watcher-core';
import type { FastifyInstance } from 'fastify';
import pino from 'pino';

import { createApiServer } from '../../api';
import { createProcessorConfig } from '../../app/initialization';
import { createQueues } from '../../app/queues';
import { createSourceRetriever } from '../../app/sources';
import type { JeevesWatcherConfig } from '../../config/types';
import {
  createEmbeddingProvider,
  type EmbeddingProvider,
} from '../../embedding';
import { EnrichmentStore } from '../../enrichment';
import { IssuesManager } from '../../issues';
import { DocumentProcessor } from '../../processor';
import { DocumentLocks } from '../../processor/DocumentLocks';
import { resolveProcessingLimits } from '../../processor/processingLimits';
import { EventQueue } from '../../queue';
import type { SourceNotifyQueue } from '../../queue/SourceNotifyQueue';
import { compileRules, VirtualRuleStore } from '../../rules';
import { buildTemplateEngine } from '../../templates';
import { ValuesManager } from '../../values';
import { VectorStoreClient } from '../../vectorStore';
import { createTestConfig } from '../helpers';
import { stub } from '../stub';
import { countingProvider, type EmbedCounter } from './countingProvider';
import {
  assertTestVectorStore,
  dropCollection,
  ensureSettledCollection,
} from './qdrant';

/** Small vector size keeps harness collections cheap. */
export const HARNESS_DIMENSIONS = 16;

/** Options for {@link startServiceHarness}. */
export interface ServiceHarnessOptions {
  /** Suite label used in the collection name. */
  label: string;
  /** `api.apiKey` for the server (undefined = no auth). */
  apiKey?: string;
  /** `vectorStore.payloadIndexes`. */
  payloadIndexes?: PayloadIndexConfig[];
  /** Further config overrides, applied last (shallow, per top-level key). */
  config?: Partial<JeevesWatcherConfig>;
  /** Listen on an ephemeral 127.0.0.1 port and expose {@link ServiceHarness.baseUrl}. */
  listen?: boolean;
  /**
   * Wrap the counted embedding provider before it is shared by the
   * processor, reindex and search (e.g. in the real shared rate limiter).
   */
  wrapEmbedding?: (provider: EmbeddingProvider) => EmbeddingProvider;
  /** The API routes' document-lock wait (default 10 s, D118). */
  documentLockWaitMs?: number;
}

/** A started harness. Call {@link ServiceHarness.close} in `afterAll`. */
export interface ServiceHarness {
  /** The Fastify API (use `inject`, or `baseUrl` when listening). */
  app: FastifyInstance;
  /** Effective config. */
  config: JeevesWatcherConfig;
  /** Throwaway Qdrant collection name. */
  collectionName: string;
  /** Vector store client bound to the collection. */
  vectorStore: VectorStoreClient;
  /** Document processor wired to the collection. */
  processor: DocumentProcessor;
  /** The processor's per-document locks (D98). */
  documentLocks: DocumentLocks;
  /** Started source notify queue behind `POST /documents`. */
  sourceQueue: SourceNotifyQueue;
  /** Enrichment store (state dir). */
  enrichmentStore: EnrichmentStore;
  /** Issues store (state dir). */
  issuesManager: IssuesManager;
  /** Live embedding counters (processor, reindex and search share one provider). */
  embeddings: EmbedCounter;
  /** Private state directory. */
  stateDir: string;
  /** Base URL when started with `listen: true`. */
  baseUrl?: string;
  /** Close the server and stores, drop the collection, remove state. */
  close: () => Promise<void>;
}

/**
 * Build the harness config: test defaults (a unique collection on the run's
 * Qdrant), a private state dir, then the caller's overrides.
 */
function buildConfig(
  options: ServiceHarnessOptions,
  stateDir: string,
): JeevesWatcherConfig {
  const base = createTestConfig({ label: options.label });
  return {
    ...base,
    stateDir,
    embedding: { ...base.embedding, dimensions: HARNESS_DIMENSIONS },
    vectorStore: {
      ...base.vectorStore,
      apiKey: process.env.QDRANT_API_KEY,
      payloadIndexes: options.payloadIndexes,
    },
    api: { ...base.api, apiKey: options.apiKey },
    ...options.config,
  };
}

/** Teardown steps registered as setup progresses (run in reverse). */
type Cleanup = (() => Promise<void> | void)[];

/** Run every cleanup step in reverse order; the first error is rethrown. */
async function runCleanup(cleanup: Cleanup): Promise<void> {
  let first: Error | undefined;
  for (const step of [...cleanup].reverse()) {
    try {
      await step();
    } catch (error) {
      first ??= error instanceof Error ? error : new Error(String(error));
    }
  }
  if (first) throw first;
}

/**
 * Start a service harness against the real Qdrant. Callers must guard with
 * `describe.skipIf(!qdrantAvailable())`. If any setup step fails, everything
 * created so far (collection included) is torn down before the error
 * propagates, so a failing `beforeAll` never leaks a collection.
 *
 * @param options - Harness options.
 * @returns The started harness.
 * @throws When the effective collection name is not a harness collection,
 * or the effective Qdrant URL is not this run's guarded instance.
 */
export async function startServiceHarness(
  options: ServiceHarnessOptions,
): Promise<ServiceHarness> {
  const cleanup: Cleanup = [];
  try {
    return await setUp(options, cleanup);
  } catch (error) {
    await runCleanup(cleanup).catch(() => undefined);
    throw error;
  }
}

/** Setup body of {@link startServiceHarness}; registers teardown as it goes. */
async function setUp(
  options: ServiceHarnessOptions,
  cleanup: Cleanup,
): Promise<ServiceHarness> {
  const stateDir = await mkdtemp(join(tmpdir(), 'jeeves-watcher-it-'));
  cleanup.push(() => rm(stateDir, { recursive: true, force: true }));
  const config = buildConfig(options, stateDir);
  const { collectionName } = config.vectorStore;
  // Harness collection name, on this run's guarded Qdrant only.
  assertTestVectorStore(config.vectorStore);
  const logger = pino({ level: 'silent' });

  const { provider: counted, counter } = countingProvider(
    createEmbeddingProvider(config.embedding),
  );
  const embeddingProvider = options.wrapEmbedding?.(counted) ?? counted;
  const vectorStore = new VectorStoreClient(
    config.vectorStore,
    embeddingProvider.dimensions,
    logger,
  );
  cleanup.push(() => dropCollection(collectionName));
  await ensureSettledCollection(vectorStore);

  const enrichmentStore = new EnrichmentStore(stateDir, logger);
  cleanup.push(() => {
    enrichmentStore.close();
  });
  const issuesManager = new IssuesManager(stateDir, logger);
  const valuesManager = new ValuesManager(stateDir, logger);
  const inferenceRules = config.inferenceRules ?? [];
  const documentLocks = new DocumentLocks(logger);
  const processor = new DocumentProcessor({
    config: createProcessorConfig(config, stateDir, undefined),
    embeddingProvider,
    vectorStore,
    compiledRules: compileRules(inferenceRules),
    logger,
    templateEngine: await buildTemplateEngine(inferenceRules),
    enrichmentStore,
    issuesManager,
    valuesManager,
    sourceRetriever: createSourceRetriever(config),
    documentLocks,
    getProcessingLimits: () => resolveProcessingLimits(config),
  });

  // Production wiring: both queues share the resolved embedding concurrency.
  const { queue, sourceQueue } = createQueues(
    config,
    { createEventQueue: (queueOptions) => new EventQueue(queueOptions) },
    processor,
    { logger, issues: issuesManager },
  );
  sourceQueue.start();
  cleanup.push(() => sourceQueue.stop());

  const app = createApiServer({
    descriptor: stub({ name: 'watcher' }),
    processor,
    vectorStore,
    embeddingProvider,
    queue,
    sourceQueue,
    config,
    logger,
    issuesManager,
    valuesManager,
    enrichmentStore,
    virtualRuleStore: new VirtualRuleStore(),
    configPath: join(stateDir, 'jeeves-watcher.config.json'),
    documentLockWaitMs: options.documentLockWaitMs,
  });
  cleanup.push(() => app.close());

  let baseUrl: string | undefined;
  if (options.listen) {
    baseUrl = await app.listen({ host: '127.0.0.1', port: 0 });
  } else {
    await app.ready();
  }

  return {
    app,
    config,
    collectionName,
    vectorStore,
    processor,
    documentLocks,
    sourceQueue,
    enrichmentStore,
    issuesManager,
    embeddings: counter,
    stateDir,
    baseUrl,
    close: () => runCleanup(cleanup),
  };
}
