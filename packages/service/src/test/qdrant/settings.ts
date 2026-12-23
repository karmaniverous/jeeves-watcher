/**
 * @module test/qdrant/settings
 * Qdrant settings that both ways of provisioning the throwaway test instance (release binary, Docker) share. Pure data.
 */

/**
 * Settings of every throwaway Qdrant: telemetry off, and small collections.
 *
 * By default Qdrant gives a collection one segment per CPU (8 at most) and a
 * write-ahead log of 32 MB files, all created at full length. Measured on 4
 * CPUs with 1.19.1, that is 216 MB in 140 files for a collection with 6
 * payload indexes, against 78 MB in 74 files with these. A suite's setup
 * waits for those files, and on Windows CI, whose disk is slow, that wait has
 * run past the 30 s hook limit.
 */
export const TEST_QDRANT_SETTINGS = {
  QDRANT__TELEMETRY_DISABLED: 'true',
  QDRANT__STORAGE__OPTIMIZERS__DEFAULT_SEGMENT_NUMBER: '1',
  QDRANT__STORAGE__WAL__WAL_CAPACITY_MB: '1',
} as const;
