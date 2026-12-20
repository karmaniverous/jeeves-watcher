/**
 * @module embedding/types
 * Embedding provider type definitions.
 */

import type pino from 'pino';

import type { EmbeddingConfig } from '../config/types';

/**
 * Per-call budget for the shared rate limiter. Providers that do not
 * rate-limit ignore the budget; providers that retry internally await
 * `beforeRetry` before each retry. When the limiter splits a call (a batch
 * over its per-minute item limit), `attempts` applies to each request and
 * `maxWaitMs` to the whole call.
 *
 * The budget bounds the limiter, not the provider's own network retries:
 * each of the `attempts` provider calls may itself retry a transient
 * (non-429) failure up to `NETWORK_RETRY_POLICY.attempts` times in all, with
 * backoff sleeps, so one `embed()` can issue up to `attempts` x 5 HTTP
 * requests.
 */
export interface EmbedOptions {
  /**
   * Maximum provider calls for this call: a 429 ends a provider call and
   * costs one attempt. With `maxWaitMs`, the call also gives up at a 429
   * whose pause would end past its deadline. Transient network retries
   * inside a provider call do not count against it (see the interface
   * note).
   */
  attempts?: number;
  /**
   * Maximum total time to wait for the limiter (token or `Retry-After`
   * pause), in ms. When a wait would exceed it, the call fails fast. The
   * provider's own network-retry backoff sleeps are not counted.
   */
  maxWaitMs?: number;
  /**
   * An interactive call (search): it may use the reserve of the rate window
   * that background calls (indexing) leave free, so it does not wait behind
   * a reindex. Default: false.
   */
  interactive?: boolean;
  /**
   * Awaited by a provider before each retry it makes internally (any HTTP
   * request after the first of an `embed()` call), so every request takes
   * its items from the shared limiter and waits out any 429 pause. Supplied by the rate-limited wrapper; it may
   * reject (e.g. `EmbeddingUnavailableError`), which the provider must
   * propagate without retrying.
   */
  beforeRetry?: () => Promise<void>;
  /**
   * Called by a provider that learns a request's actual input tokens
   * (Bedrock's `X-Amzn-Bedrock-Input-Token-Count`), once per request it
   * sends, so the rate-limited wrapper can replace its estimate. Supplied
   * by the wrapper; providers that report nothing ignore it.
   */
  onInputTokens?: (tokens: number) => void;
  /**
   * What the texts are: documents being indexed, or a search query. Models
   * that embed the two differently (Cohere Embed v4 on Bedrock) need it;
   * others ignore it. Default: `document`.
   */
  inputType?: EmbedInputType;
}

/** What embedded texts are: indexed documents or a search query. */
export type EmbedInputType = 'document' | 'query';

/**
 * An embedding provider that converts text into vector representations.
 */
export interface EmbeddingProvider {
  /** Generate embedding vectors for the given texts, one per text, in order. */
  embed(texts: string[], options?: EmbedOptions): Promise<number[][]>;
  /** The dimensionality of the embedding vectors. */
  dimensions: number;
  /**
   * Check, once at start, that the provider can serve (e.g. a probe
   * embedding). A rejection fails the start; absent, nothing is checked.
   */
  init?: () => Promise<void>;
}

/**
 * Factory function for creating embedding providers.
 */
export type ProviderFactory = (
  config: EmbeddingConfig,
  logger?: pino.Logger,
) => EmbeddingProvider;
