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

/* Which melds a restricted target may use. Sequence-only hands leave pairs as heads, never as
 * partial triplets; triplet-only hands drop runs and their partials. */
export interface MeldShapes {
  sequences: boolean;
  triplets: boolean;
}

/* Standard-form distance with the target restricted to `shapes`. Suits and honors are searched
 * separately, and each group's reachable (melds, partials, head) results are memoized, so repeated
 * hands that differ in one suit cost one small search. */
export function calculateShapedShanten(counts: ArrayLike<number>, targetMelds: number, shapes: MeldShapes): number {
  const groups: GroupState[][] = [];
  for (let start = 0; start < 27; start += 9) groups.push(groupStates(counts, start, 9, true, shapes));
  groups.push(groupStates(counts, 27, 7, false, shapes));

  let best = Infinity;
  const visit = (index: number, melds: number, partials: number, heads: number): void => {
    if (index === groups.length) {
      const useful = Math.min(partials, Math.max(targetMelds - melds, 0));
      best = Math.min(best, 2 * targetMelds - 2 * Math.min(melds, targetMelds) - useful - heads);
      return;
    }
    for (const state of groups[index]!) {
      if (heads + state.head <= 1) visit(index + 1, melds + state.melds, partials + state.partials, heads + state.head);
    }
  };
  visit(0, 0, 0, 0);
  return best;
}

interface GroupState {
  melds: number;
  partials: number;
  head: 0 | 1;
}

const EMPTY_GROUP: GroupState[] = [{ melds: 0, partials: 0, head: 0 }];
const groupCache = new Map<string, GroupState[]>();

function groupStates(counts: ArrayLike<number>, start: number, size: number, suited: boolean, shapes: MeldShapes): GroupState[] {
  const local: number[] = [];
  let key = `${suited ? "s" : "h"}${shapes.sequences ? 1 : 0}${shapes.triplets ? 1 : 0}`;
  let total = 0;
  for (let i = 0; i < size; i++) {
    const count = counts[start + i]!;
    local.push(count);
    total += count;
    key += count;
  }
  if (total === 0) return EMPTY_GROUP;
  const cached = groupCache.get(key);
  if (cached) return cached;

  const found = new Set<number>();
  const search = (from: number, melds: number, partials: number, head: 0 | 1): void => {
    let next = from;
    while (next < size && local[next]! === 0) next++;
    if (next === size) {
      found.add((melds << 8) | (partials << 1) | head);
      return;
    }
    const count = local[next]!;
    if (shapes.triplets && count >= 3) {
      local[next]! -= 3;
      search(next, melds + 1, partials, head);
      local[next]! += 3;
    }
    if (suited && shapes.sequences && next + 2 < size && local[next + 1]! > 0 && local[next + 2]! > 0) {
      local[next]!--; local[next + 1]!--; local[next + 2]!--;
      search(next, melds + 1, partials, head);
      local[next]!++; local[next + 1]!++; local[next + 2]!++;
    }
    if (count >= 2) {
      local[next]! -= 2;
      if (!head) search(next, melds, partials, 1);
      if (shapes.triplets) search(next, melds, partials + 1, head);
      local[next]! += 2;
    }
    if (suited && shapes.sequences && next + 1 < size && local[next + 1]! > 0) {
      local[next]!--; local[next + 1]!--;
      search(next, melds, partials + 1, head);
      local[next]!++; local[next + 1]!++;
    }
    if (suited && shapes.sequences && next + 2 < size && local[next + 2]! > 0) {
      local[next]!--; local[next + 2]!--;
      search(next, melds, partials + 1, head);
      local[next]!++; local[next + 2]!++;
    }
    local[next]!--;
    search(next, melds, partials, head);
    local[next]!++;
  };
  search(0, 0, 0, 0);

  // Drop results that another result with the same head matches or beats in melds and partials.
  const all = [...found].map((code): GroupState => ({ melds: code >> 8, partials: (code >> 1) & 127, head: (code & 1) as 0 | 1 }));
  const kept = all.filter((a) => !all.some((b) =>
    b !== a && b.head === a.head && b.melds >= a.melds && b.partials >= a.partials && (b.melds > a.melds || b.partials > a.partials)));
  groupCache.set(key, kept);
  return kept;
}

function standardFormShanten(counts: Uint8Array, targetMelds: number, shapes: MeldShapes = { sequences: true, triplets: true }): number {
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

    if (shapes.triplets && counts[next]! >= 3) {
      counts[next]! -= 3;
      search(melds + 1, partials, hasPair);
      counts[next]! += 3;
    }

    if (shapes.sequences && canStartChi(next) && counts[next + 1]! > 0 && counts[next + 2]! > 0) {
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
      if (shapes.triplets) search(melds, partials + 1, hasPair); // or as a proto-triplet
      counts[next]! += 2;
    }

    if (shapes.sequences && isSuited(next) && rankOf(next) <= 8 && counts[next + 1]! > 0) {
      counts[next]!--;
      counts[next + 1]!--;
      search(melds, partials + 1, hasPair);
      counts[next]!++;
      counts[next + 1]!++;
    }

    if (shapes.sequences && isSuited(next) && rankOf(next) <= 7 && counts[next + 2]! > 0) {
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
