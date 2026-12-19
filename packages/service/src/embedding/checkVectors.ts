/**
 * @module embedding/checkVectors
 * Checks a provider's answer: one vector per text, each of the configured size. Pure; no I/O.
 */

/**
 * Check that a provider returned one vector per text, each of `dimensions`
 * values.
 *
 * @param provider - Provider name, for the message (e.g. `Gemini`).
 * @param vectors - The vectors returned.
 * @param texts - How many texts were sent.
 * @param dimensions - The configured vector size.
 * @returns The vectors, unchanged.
 * @throws When the count or a size differs.
 */
export function checkVectors(
  provider: string,
  vectors: number[][],
  texts: number,
  dimensions: number,
): number[][] {
  if (vectors.length !== texts) {
    throw new Error(
      `${provider} embedding returned ${String(vectors.length)} vectors for ${String(texts)} texts`,
    );
  }
  for (const vector of vectors) {
    if (vector.length !== dimensions) {
      throw new Error(
        `${provider} embedding returned invalid dimensions: expected ${String(dimensions)}, got ${String(vector.length)}`,
      );
    }
  }
  return vectors;
}
