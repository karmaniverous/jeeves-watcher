/**
 * @module vectorStore/types
 * Vector store interface and type definitions.
 */

import type { CollectionEmbedding } from '@karmaniverous/jeeves-watcher-core';

/**
 * A point to upsert into the vector store.
 */
export interface VectorPoint {
  /** The point ID. */
  id: string;
  /** The embedding vector. */
  vector: number[];
  /** The payload metadata. */
  payload: Record<string, unknown>;
}

/**
 * A search result from the vector store.
 */
export interface SearchResult {
  /** The point ID. */
  id: string;
  /** The similarity score. */
  score: number;
  /** The payload metadata. */
  payload: Record<string, unknown>;
}

/**
 * A scrolled point from the vector store.
 */
export interface ScrolledPoint {
  /** The point ID. */
  id: string;
  /** The payload metadata. */
  payload: Record<string, unknown>;
}

/** Result of a single scroll page. */
export interface ScrollPageResult {
  /** Matched points. */
  points: ScrolledPoint[];
  /** Cursor for next page, or `undefined` when no more pages. */
  nextCursor?: string | number;
}

/** Payload field schema information as reported by Qdrant. */
export interface PayloadFieldSchema {
  /** Qdrant data type for the field (e.g. `keyword`, `text`, `integer`). */
  type: string;
}

/**
 * Collection stats and payload schema information.
 */
export interface CollectionInfo {
  /** Total number of points in the collection. */
  pointCount: number;
  /** Vector dimensions for the collection's configured vector params. */
  dimensions: number;
  /** The embedding the collection records in its metadata (Design 4). */
  embedding?: CollectionEmbedding;
  /** Payload field schema keyed by field name. */
  payloadFields: Record<string, PayloadFieldSchema>;
}

/**
 * Abstract interface for vector store operations.
 *
 * Enables dependency inversion and easier testing.
 */
export interface VectorStore {
  /**
   * Ensure the collection exists with correct configuration. With an
   * embedding, a new collection records it and an existing one is checked
   * against it (a mismatch rejects).
   */
  ensureCollection(embedding?: CollectionEmbedding): Promise<void>;

  /**
   * Count points matching a filter.
   *
   * @param filter - Optional Qdrant filter.
   * @returns The number of matching points.
   */
  count(filter?: Record<string, unknown>): Promise<number>;

  /**
   * Upsert points into the collection.
   *
   * @param points - The points to upsert.
   */
  upsert(points: VectorPoint[]): Promise<void>;

  /**
   * Delete points by their IDs.
   *
   * @param ids - The point IDs to delete.
   */
  delete(ids: string[]): Promise<void>;

  /**
   * Set payload fields for the specified point IDs.
   *
   * @param ids - Point IDs to update.
   * @param payload - Payload fields to set.
   */
  setPayload(ids: string[], payload: Record<string, unknown>): Promise<void>;

  /**
   * Remove payload keys from the specified point IDs (other keys kept).
   *
   * @param ids - Point IDs to update.
   * @param keys - Payload keys to remove.
   */
  deletePayload(ids: string[], keys: string[]): Promise<void>;

  /**
   * Whether `field` has a ready `keyword` payload index, so a by-filter
   * write on it is cheap (D154). A system index counts once its background
   * build returned; any other field when it was keyword-indexed at startup.
   *
   * @param field - Payload field.
   * @returns True when by-filter writes on `field` may be used.
   */
  keywordIndexReady(field: string): boolean;

  /**
   * Set payload fields on every point matching a filter (D139).
   *
   * @param filter - Qdrant filter selecting one document's points.
   * @param payload - Payload fields to set.
   */
  setPayloadWhere(
    filter: Record<string, unknown>,
    payload: Record<string, unknown>,
  ): Promise<void>;

  /**
   * Remove payload keys from every point matching a filter (D139).
   *
   * @param filter - Qdrant filter selecting one document's points.
   * @param keys - Payload keys to remove.
   */
  deletePayloadWhere(
    filter: Record<string, unknown>,
    keys: string[],
  ): Promise<void>;

  /**
   * The IDs among `ids` that exist, in the given order (no payload, no
   * vectors; needs no index, D154).
   *
   * @param ids - Candidate point IDs.
   * @returns The existing IDs.
   */
  existingIds(ids: string[]): Promise<string[]>;

  /**
   * Get the payload of a point by ID.
   *
   * @param id - The point ID.
   * @returns The payload, or `null` if the point doesn't exist.
   * @throws When the read fails (never reported as a missing point).
   */
  getPayload(id: string): Promise<Record<string, unknown> | null>;

  /**
   * Get collection info including point count, dimensions, and payload field schema.
   */
  getCollectionInfo(): Promise<CollectionInfo>;

  /**
   * Search for similar vectors.
   *
   * @param vector - The query vector.
   * @param limit - Maximum results to return.
   * @param filter - Optional Qdrant filter.
   * @param offset - Optional result offset.
   * @returns An array of search results.
   */
  search(
    vector: number[],
    limit: number,
    filter?: Record<string, unknown>,
    offset?: number,
  ): Promise<SearchResult[]>;

  /**
   * Scroll one page of points matching a filter.
   *
   * @param filter - Optional Qdrant filter.
   * @param limit - Page size.
   * @param offset - Cursor offset from previous page.
   * @param fields - Optional field projection.
   * @returns Page of points and next cursor.
   */
  scrollPage(
    filter?: Record<string, unknown>,
    limit?: number,
    offset?: string | number,
    fields?: string[],
  ): Promise<ScrollPageResult>;

  /**
   * Scroll through all points matching a filter.
   *
   * @param filter - Optional Qdrant filter.
   * @param limit - Page size for scrolling.
   * @yields Scrolled points.
   */
  scroll(
    filter?: Record<string, unknown>,
    limit?: number,
  ): AsyncGenerator<ScrolledPoint>;

  /**
   * Create a full-text payload index on the specified field.
   *
   * @param fieldName - The payload field to index.
   */
  ensureTextIndex(fieldName: string): Promise<void>;

  /**
   * Hybrid search combining dense vector and full-text match with RRF fusion.
   *
   * @param vector - The query vector.
   * @param queryText - The raw query text for full-text matching.
   * @param limit - Maximum results to return.
   * @param textWeight - Weight for text results in RRF (0–1).
   * @param filter - Optional Qdrant filter.
   * @param offset - Optional result offset for pagination.
   * @returns An array of search results.
   */
  hybridSearch(
    vector: number[],
    queryText: string,
    limit: number,
    textWeight: number,
    filter?: Record<string, unknown>,
    offset?: number,
  ): Promise<SearchResult[]>;

  /**
   * Retrieve points with their vectors by ID.
   *
   * @param ids - The point IDs to retrieve.
   * @returns Points with vectors and payloads; missing IDs are omitted.
   */
  getPointsWithVectors(ids: string[]): Promise<VectorPoint[]>;
}
