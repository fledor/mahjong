import { TILE_TYPE_COUNT, TileId, canStartChi, isSuited, rankOf } from "./tiles.js";
import { foldCaishen } from "./wenzhou.js";

/* Hand distance: 0 is one tile from winning and -1 is complete. The concealed tiles complete the
 * melds still needed beside `exposedMelds`. Thirteen Orphans, and Seven Pairs where the ruleset
 * allows it, count only for a fully concealed hand. */
export function calculateShanten(counts: ArrayLike<number>, exposedMelds: number, sevenPairs: boolean): number {
  const working = Uint8Array.from(counts);
  const standard = standardFormShanten(working, 4 - exposedMelds);
  if (exposedMelds > 0) return standard;
  return Math.min(standard, thirteenOrphansShanten(working), sevenPairs ? sevenPairsShanten(working) : Infinity);
}

/* Estimate the standard Wenzhou shape with five melds and a pair. Remove physical jokers and
 * subtract their substitution capacity; fold White Dragon proxies into the revealed identity.
 * Canonical special shapes and pair restrictions are not included in this heuristic. */
export function calculateWenzhouShanten(
  counts: ArrayLike<number>,
  jokerTile: TileId,
  exposedMelds = 0,
): number {
  const { working, wildcards } = foldCaishen(counts, jokerTile);
  const natural = standardFormShanten(working, 5 - exposedMelds);
  return Math.max(-1, natural - wildcards);
}

function standardFormShanten(counts: Uint8Array, targetMelds: number): number {
  let best = Infinity;

  function formula(melds: number, partials: number, hasPair: boolean): number {
    const usefulPartials = Math.min(partials, targetMelds - melds);
    return 2 * targetMelds - 2 * melds - usefulPartials - (hasPair ? 1 : 0);
  }

  function search(melds: number, partials: number, hasPair: boolean): void {
    if (melds + partials >= targetMelds + 1) {
      best = Math.min(best, formula(melds, partials, hasPair));
      return;
    }

    const next = counts.findIndex((count) => count > 0);
    if (next === -1) {
      best = Math.min(best, formula(melds, partials, hasPair));
      return;
    }

    if (counts[next]! >= 3) {
      counts[next]! -= 3;
      search(melds + 1, partials, hasPair);
      counts[next]! += 3;
    }

    if (canStartChi(next) && counts[next + 1]! > 0 && counts[next + 2]! > 0) {
      counts[next]!--;
      counts[next + 1]!--;
      counts[next + 2]!--;
      search(melds + 1, partials, hasPair);
      counts[next]!++;
      counts[next + 1]!++;
      counts[next + 2]!++;
    }

    if (counts[next]! >= 2) {
      counts[next]! -= 2;
      if (!hasPair) search(melds, partials, true); // reserve as the pair
      search(melds, partials + 1, hasPair);
      counts[next]! += 2;
    }

    if (isSuited(next) && rankOf(next) <= 8 && counts[next + 1]! > 0) {
      counts[next]!--;
      counts[next + 1]!--;
      search(melds, partials + 1, hasPair);
      counts[next]!++;
      counts[next + 1]!++;
    }

    if (isSuited(next) && rankOf(next) <= 7 && counts[next + 2]! > 0) {
      counts[next]!--;
      counts[next + 2]!--;
      search(melds, partials + 1, hasPair);
      counts[next]!++;
      counts[next + 2]!++;
    }

    // Treat one copy of this tile as isolated dead weight and move on.
    counts[next]!--;
    search(melds, partials, hasPair);
    counts[next]!++;
  }

  search(0, 0, false);
  return best;
}

function sevenPairsShanten(counts: ArrayLike<number>): number {
  let pairs = 0;
  let kinds = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = counts[tile]!;
    if (count === 0) continue;
    kinds++;
    if (count >= 2) pairs++;
  }
  return 6 - pairs + Math.max(0, 7 - kinds);
}

function thirteenOrphansShanten(counts: ArrayLike<number>): number {
  let kinds = 0;
  let hasPair = false;
  for (const tile of TERMINAL_AND_HONOR_TILES) {
    const count = counts[tile]!;
    if (count === 0) continue;
    kinds++;
    if (count >= 2) hasPair = true;
  }
  return 13 - kinds - (hasPair ? 1 : 0);
}

const TERMINAL_AND_HONOR_TILES: TileId[] = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
