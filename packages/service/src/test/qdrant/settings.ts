/**
 * @module test/qdrant/settings
 * Qdrant settings that both ways of provisioning the throwaway test instance (release binary, Docker) share. Pure data.
 */

/**
 * Settings of every throwaway Qdrant: telemetry off, and small collections.
 *
 * By default Qdrant gives a collection a segment for every two CPUs (from 2 to
 * 8) and a write-ahead log of 32 MB files, all created at full length. Measured
 * on 4 CPUs with 1.19.1, a collection with 6 payload indexes is 216 MB of files
 * (140 of them, by length; sparse on Linux), and 78 MB (74) with these. Every
 * suite's setup waits for its collection, and on Windows CI one ran past the
 * 30 s hook limit, most likely held up by the disk.
 */
export const TEST_QDRANT_SETTINGS = {
  QDRANT__TELEMETRY_DISABLED: 'true',
  QDRANT__STORAGE__OPTIMIZERS__DEFAULT_SEGMENT_NUMBER: '1',
  QDRANT__STORAGE__WAL__WAL_CAPACITY_MB: '1',
} as const;
