import { TILE_TYPE_COUNT, TileId, canStartChi, totalTileCount } from "./tiles.js";

/* Tiles in a complete standard hand with no melds already called: 4x3 + 2. */
export const STANDARD_HAND_SIZE = 14;

export type MeldType = "chi" | "peng" | "pair";

export interface Meld {
  type: MeldType;
  /* For chi: the lowest tile of the run. For peng/pair: the tile itself. */
  tile: TileId;
}

/* Return every partition into chi/peng melds and one pair so scoring can choose the best. This
 * accepts partial concealed hands; isStandardWinningHand enforces the full hand size. */
export function decomposeStandardHand(counts: ArrayLike<number>): Meld[][] {
  const working = Uint8Array.from(counts);
  const results: Meld[][] = [];

  for (let pairTile = 0; pairTile < TILE_TYPE_COUNT; pairTile++) {
    if (working[pairTile]! < 2) continue;
    working[pairTile]! -= 2;
    const melds: Meld[] = [{ type: "pair", tile: pairTile }];
    collectGroupings(working, melds, results);
    melds.pop();
    working[pairTile]! += 2;
  }

  return results;
}

export function isStandardWinningHand(counts: ArrayLike<number>): boolean {
  if (totalTileCount(counts) !== STANDARD_HAND_SIZE) return false;
  return decomposeStandardHand(counts).length > 0;
}

/* Resolves the lowest remaining tile into a peng or the start of a chi. Always resolving that
 * tile first enumerates each grouping exactly once. */
function collectGroupings(counts: Uint8Array, melds: Meld[], results: Meld[][]): void {
  const next = counts.findIndex((count) => count > 0);
  if (next === -1) {
    results.push(melds.slice());
    return;
  }

  if (counts[next]! >= 3) {
    counts[next]! -= 3;
    melds.push({ type: "peng", tile: next });
    collectGroupings(counts, melds, results);
    melds.pop();
    counts[next]! += 3;
  }

  if (canStartChi(next) && counts[next + 1]! > 0 && counts[next + 2]! > 0) {
    counts[next]!--;
    counts[next + 1]!--;
    counts[next + 2]!--;
    melds.push({ type: "chi", tile: next });
    collectGroupings(counts, melds, results);
    melds.pop();
    counts[next]!++;
    counts[next + 1]!++;
    counts[next + 2]!++;
  }
}
