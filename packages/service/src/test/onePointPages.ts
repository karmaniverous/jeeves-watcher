/**
 * @module test/onePointPages
 * Pages of one point each for a stubbed `scrollPage`, so that a caller that stops after the first page misses points. The cursor is a position among the points that match now, not a point ID as in Qdrant: don't delete between two pages. Pure.
 */

import type { ScrolledPoint, ScrollPageResult } from '../vectorStore';

/**
 * The page at `cursor`, from the points that match when it is read.
 *
 * @param points - Every matching point.
 * @param cursor - The cursor of the previous page (none for the first).
 * @returns One point, and the cursor of the next page if there is one.
 */
export function onePointPage(
  points: ScrolledPoint[],
  cursor: string | number = 0,
): ScrollPageResult {
  const at = Number(cursor);
  return {
    points: points.slice(at, at + 1),
    nextCursor: at + 1 < points.length ? at + 1 : undefined,
  };
}
