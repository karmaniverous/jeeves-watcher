/**
 * @module api/apiServerOptions
 * Options accepted by createApiServer: processor, stores, queues, config access, trackers and optional collaborators (virtual rules, VCS, source queue). Types only.
 */

import type { JeevesComponentDescriptor } from '@karmaniverous/jeeves';
import type {
  ChangeSourceHealth,
  IndexCheckHealth,
} from '@karmaniverous/jeeves-watcher-core';
import type pino from 'pino';

import type { JeevesWatcherConfig } from '../config/types';
import type { EmbeddingProvider } from '../embedding';
import type { EmbeddingHealthSnapshot } from '../embedding/EmbeddingHealth';
import type { EnrichmentStoreInterface } from '../enrichment';
import type { GitignoreFilter } from '../gitignore';
import type { AllHelpersIntrospection } from '../helpers';
import type { IssuesManager } from '../issues';
import type { WatcherProcessor } from '../processor';
import type { PausableQueue } from '../queue';
import type { SourceNotifyQueue } from '../queue/SourceNotifyQueue';
import type { VirtualRuleStore } from '../rules/virtualRules';
import type { ValuesManager } from '../values';
import type { VcsCoordinator } from '../vcs/VcsCoordinator';
import type { VectorStoreClient } from '../vectorStore';
import type { FileSystemWatcher } from '../watcher';
import type { InitialScanTracker } from './InitialScanTracker';
import type { ReindexTracker } from './ReindexTracker';

/**
 * Options for `createApiServer`.
 */
export interface ApiServerOptions {
  /**
   * Queues paused while a prune deletes points. The service passes
   * `combinePausableQueues(fileQueue, sourceQueue)` (`app/index.ts`), so a
   * prune quiesces both the file event queue and the source notify queue.
   */
  queue: PausableQueue;
  /** Source notify queue (`POST /documents`); absent in file-only setups. */
  sourceQueue?: SourceNotifyQueue;
  /** The component descriptor (used for config-apply handler). */
  descriptor: JeevesComponentDescriptor;
  /** The document processor: file and source operations. */
  processor: WatcherProcessor;
  /** The vector store client. */
  vectorStore: VectorStoreClient;
  /** The embedding provider. */
  embeddingProvider: EmbeddingProvider;
  /** The application configuration (used as initial/fallback value). */
  config: JeevesWatcherConfig;
  /** Config getter for live config access after hot-reload. */
  getConfig?: () => JeevesWatcherConfig;
  /** The logger instance. */
  logger: pino.Logger;
  /** The issues manager. */
  issuesManager: IssuesManager;
  /** The values manager. */
  valuesManager: ValuesManager;
  /** The reindex tracker (optional, created if not provided). */
  reindexTracker?: ReindexTracker;
  /** Path to the config file on disk. */
  configPath: string;
  /** Helper introspection for merged document. */
  helperIntrospection?: AllHelpersIntrospection;
  /** Virtual rule store for externally registered inference rules (the
   * `/rules/*` routes). */
  virtualRuleStore: VirtualRuleStore;
  /** Gitignore filter for reindex path validation. */
  gitignoreFilter?: GitignoreFilter;
  /** Service version string for /status endpoint. */
  version?: string;
  /** Initial scan tracker for /status visibility. */
  initialScanTracker?: InitialScanTracker;
  /** Filesystem watcher instance for /walk endpoint (its inventory, D83). */
  fileSystemWatcher?: FileSystemWatcher;
  /** Getter for live filesystem watcher access after hot-reload rebuilds. */
  getFileSystemWatcher?: () => FileSystemWatcher | undefined;
  /** Optional enrichment store for persisted enrichment metadata. */
  enrichmentStore?: EnrichmentStoreInterface;
  /** VCS coordinator for the git-backed versioning (`/vcs/*`) routes; without
   * it they answer as unregistered (`api/featureGates`). */
  vcsCoordinator?: VcsCoordinator;
  /**
   * Longest document-lock wait of `POST /metadata`, `POST /rules/reapply`
   * and `POST /documents/delete` (default 10 s, D118; tests only).
   */
  documentLockWaitMs?: number;
  /** Embedding health (`GET /status` `health.embedding`, D88). */
  embeddingHealth?: {
    /** The current embedding health. */
    snapshot: () => EmbeddingHealthSnapshot;
  };
  /** Change-source health (`GET /status` `health.changeSource`, D133). */
  changeSourceHealth?: {
    /** The current change-source health. */
    snapshot: () => ChangeSourceHealth;
  };
  /** Index check at start (`health.indexCheck`, D197). */
  indexCheckHealth?: {
    /** The current index-check health. */
    snapshot: () => IndexCheckHealth;
  };
}
