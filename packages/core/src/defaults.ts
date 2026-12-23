/**
 * @module defaults
 * Default configuration values for jeeves-watcher. Pure data export, no I/O or side effects.
 */

import { DEFAULT_PORTS } from '@karmaniverous/jeeves';

import type { JeevesWatcherConfig } from './types.js';

/** Default root-level config values. */
export const ROOT_DEFAULTS = {
  /** Relative to the working directory. */
  stateDir: '.jeeves-metadata',
  /** How long each step of a graceful shutdown may take. */
  shutdownTimeoutMs: 10000,
  /** Cap on system-error backoff; embedding 429 pauses wait up to max(this, 65 s). */
  maxBackoffMs: 60000,
} satisfies Partial<JeevesWatcherConfig>;

/** Default configWatch values. */
export const CONFIG_WATCH_DEFAULTS = {
  /** Reload when the config file changes. */
  enabled: true,
  /** Quiet time after the last change to the file before it is read. */
  debounceMs: 1000,
};

/** Default API values. */
export const API_DEFAULTS = {
  /** Loopback only: other machines can't reach the API. */
  host: '127.0.0.1',
  /** The port the Jeeves components expect the watcher on. */
  port: DEFAULT_PORTS.watcher,
  /**
   * How long the replies of `GET /status`, `/config`, `/config/schema` and
   * `/issues`, and of a file render, are reused.
   */
  cacheTtlMs: 30000,
};

/** Default reindex values. */
export const REINDEX_DEFAULTS = {
  /** Files (and source documents, and stored-rule lookups) in flight at once. */
  concurrency: 50,
};

/** Default logging values. */
export const LOGGING_DEFAULTS = {
  /** The least severe level that is logged. */
  level: 'info' as const,
};

/** Default log rotation, applied when `logging.file` is set (D171). */
export const LOGGING_ROTATION_DEFAULTS = {
  /** Size at which the file is rotated, whatever its age (`k`, `m` or `g`). */
  maxSize: '10m',
  /** How often the file is rotated, whatever its size. */
  frequency: 'daily' as const,
  /** Rotated files kept beside the current one; the oldest goes first. */
  maxFiles: 14,
};

/** Default watch configuration. */
export const WATCH_DEFAULTS = {
  /** Wait after the last event on a file before it is queued. */
  debounceMs: 300,
  /**
   * How long a file must stay unchanged, so that a copy in progress is not
   * read.
   */
  stabilityThresholdMs: 500,
  /** Native events; polling is for network drives, which may send none. */
  usePolling: false,
  /** `@parcel/watcher` unless polling or set to chokidar (D125). */
  changeSource: 'parcel' as const,
  /** Time between polls; used only with `usePolling`. */
  pollIntervalMs: 1000,
  /** Periodic reconciliation every 15 minutes (D111); 0 disables it. */
  reconcileIntervalMs: 900_000,
  /** Index check after the start walk (D197). */
  indexCheckOnStart: true,
  /** Skip files that a `.gitignore` of their repository excludes. */
  respectGitignore: true,
};

/** Default VCS configuration. */
export const VCS_DEFAULTS = {
  /** Version control is opt-in. */
  enabled: false,
  /** How long changes are collected into one commit. */
  commitThrottleMs: 30000,
  /** Most files in one commit; more go into further commits. */
  maxBatchSize: 1000,
  /** 100 MB (decimal), under GitHub's 100 MiB per-file limit (D80). */
  maxFileBytes: 100_000_000,
  /** Commit messages written by a model. */
  commitMessage: {
    /**
     * Only has an effect with a usable provider; without one, messages come
     * from a template.
     */
    enabled: true,
    /** The Anthropic Messages API; the alternative is `bedrock`. */
    provider: 'anthropic',
    /** The one source of the default model: schema default and service fallback. */
    model: 'claude-haiku-5-5',
    /** Output-token budget of one commit-message request (D219). */
    maxTokens: 1024,
  },
  /** What the scheduled squash keeps of the history. */
  retention: {
    /** Commits older than this are squashed into one baseline. */
    maxAgeDays: 30,
    /**
     * Most commits kept, whichever files they touch; older ones are squashed
     * into the baseline.
     */
    maxVersions: 100,
    /** When the squash runs: every day at midnight. */
    squashCron: '0 0 * * *',
  },
};

/**
 * Default processing ceilings (D44, D64): from the 2026-10-31 corpus survey,
 * which only the single largest document exceeded.
 */
export const PROCESSING_DEFAULTS = {
  /** 64 MiB, checked with `stat` before extraction. */
  maxFileBytes: '64m',
  /** Most chunks one document may be split into. */
  maxChunksPerFile: 5000,
  /** 8 MiB of extracted text (UTF-8 bytes). */
  maxTextBytes: '8m',
} as const;

/** Default embedding configuration. */
export const EMBEDDING_DEFAULTS = {
  /** `embedding.model` when unset (a Gemini model; `bedrock` must set its own). */
  model: 'gemini-embedding-001',
  /** Longest chunk, in characters. */
  chunkSize: 1000,
  /** Characters a chunk repeats from the end of the one before it. */
  chunkOverlap: 200,
  /** The default model's native vector size. */
  dimensions: 3072,
  /**
   * Embedded items (texts) per minute, not requests: about 80% of Gemini
   * Tier 2's 5,000 per minute. The one source of the default.
   */
  rateLimitPerMinute: 4000,
  /** Files embedded at once, and as many source documents beside them. */
  concurrency: 5,
};

/** Defaults of the `bedrock` embedding provider (D214, D218). */
export const BEDROCK_EMBEDDING_DEFAULTS = {
  /** Cohere Embed v4's largest size (D214). */
  dimensions: 1536,
  /** Cohere Embed v4's texts per request. */
  batchSize: 96,
};

/** Default init command config template. */
export const INIT_CONFIG_TEMPLATE = {
  /**
   * Lets an editor validate and complete the file; relative to the config file.
   */
  $schema: 'node_modules/@karmaniverous/jeeves-watcher/config.schema.json',
  /** What is indexed. */
  watch: {
    /**
     * Every text and document format the watcher can extract, in any folder.
     */
    paths: ['**/*.{md,markdown,txt,text,json,html,htm,pdf,docx}'],
    /**
     * Dependencies and Git's own files. The default `stateDir` is not covered:
     * add it when `paths` reaches it.
     */
    ignored: ['**/node_modules/**', '**/.git/**', '**/.jeeves-watcher/**'],
  },
  /**
   * Written out, though these are the defaults, so that they are easy to
   * change.
   */
  configWatch: CONFIG_WATCH_DEFAULTS,
  /** How text becomes vectors. The API key is left for the user to add. */
  embedding: {
    /** Google Gemini. */
    provider: 'gemini' as const,
    /** The default model, which the new collection will record. */
    model: EMBEDDING_DEFAULTS.model,
    /** The model's native size (the service requests exactly this size). */
    dimensions: EMBEDDING_DEFAULTS.dimensions,
  },
  /** Where the vectors are stored. */
  vectorStore: {
    /** A Qdrant server on this machine, on its default port. */
    url: 'http://127.0.0.1:6333',
    /** Created on the first start. */
    collectionName: 'jeeves-watcher',
  },
  /** Where issues, facet values and enrichments are kept. */
  stateDir: ROOT_DEFAULTS.stateDir,
  /** Where the HTTP API listens. */
  api: API_DEFAULTS,
  /** Logged to standard output, since no file is named. */
  logging: LOGGING_DEFAULTS,
};
