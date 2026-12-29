/**
 * @module test/stub
 * Typed stand-ins for collaborators a test doesn't use in full. Pure.
 */

/**
 * Pass a partial object where the whole type is asked for. What the partial
 * holds is checked against the type; what it leaves out is `undefined`.
 *
 * @typeParam T - The type to stand in for.
 * @param partial - The members the test needs.
 * @returns The same object, as `T`.
 */
export function stub<T>(partial: NoInfer<Partial<T>>): T {
  return partial as T;
}
