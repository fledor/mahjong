import { TILE_TYPE_COUNT, TileId, canStartChow, totalTileCount } from "./tiles.js";

export const STANDARD_HAND_SIZE = 14;

export type MeldType = "chow" | "pung" | "pair";

export interface Meld {
  type: MeldType;
  tile: TileId;
}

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

function collectGroupings(counts: Uint8Array, melds: Meld[], results: Meld[][]): void {
  const next = counts.findIndex((count) => count > 0);
  if (next === -1) {
    results.push(melds.slice());
    return;
  }

  if (counts[next]! >= 3) {
    counts[next]! -= 3;
    melds.push({ type: "pung", tile: next });
    collectGroupings(counts, melds, results);
    melds.pop();
    counts[next]! += 3;
  }

  if (canStartChow(next) && counts[next + 1]! > 0 && counts[next + 2]! > 0) {
    counts[next]!--;
    counts[next + 1]!--;
    counts[next + 2]!--;
    melds.push({ type: "chow", tile: next });
    collectGroupings(counts, melds, results);
    melds.pop();
    counts[next]!++;
    counts[next + 1]!++;
    counts[next + 2]!++;
  }
}
