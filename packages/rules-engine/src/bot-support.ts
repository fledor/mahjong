import type { BotNoise } from "./bot-levels.js";
import { calculateShapedShanten, type MeldShapes } from "./shanten.js";
import { knownConcealedGangTiles, type GameState, type MeldedSet, type Seat } from "./state.js";
import { TILE_TYPE_COUNT, type TileId } from "./tiles.js";

const isSuitedTile = (tile: number) => tile < 27;

/* The same hand recurs across discards and plans, so restricted distances are memoized. */
const distanceCache = new Map<string, number>();
const DISTANCE_CACHE_LIMIT = 200_000;

export function shapedDistance(counts: Uint8Array, target: number, shapes: MeldShapes): number {
  const key = `${shapes.sequences ? "s" : ""}${shapes.triplets ? "t" : ""}${target}:${counts.join("")}`;
  let distance = distanceCache.get(key);
  if (distance === undefined) {
    if (distanceCache.size >= DISTANCE_CACHE_LIMIT) distanceCache.clear();
    distance = calculateShapedShanten(counts, target, shapes);
    distanceCache.set(key, distance);
  }
  return distance;
}

/* The chance of at least `hits` successes in `draws` independent draws that each succeed with
 * probability `p`. */
export function atLeast(hits: number, draws: number, p: number): number {
  if (hits <= 0) return 1;
  if (p <= 0 || draws < hits) return 0;
  if (p >= 1) return 1;
  let below = 0;
  let term = (1 - p) ** draws;
  for (let j = 0; j < hits; j++) {
    below += term;
    term *= ((draws - j) / (j + 1)) * (p / (1 - p));
  }
  return Math.max(0, 1 - below);
}

/* A tile can only help when the hand already holds it or a neighbor within two ranks. */
export function isRelevant(counts: ArrayLike<number>, tile: number): boolean {
  if (counts[tile]! > 0) return true;
  if (tile >= 27) return false;
  const rank = tile % 9;
  for (let offset = -2; offset <= 2; offset++) {
    const rankAt = rank + offset;
    if (rankAt >= 0 && rankAt < 9 && counts[tile + offset]! > 0) return true;
  }
  return false;
}

/* The best-valued entry, or with the noise's chance one of the next best. */
export function chooseRanked<T extends { value: number }>(ranked: readonly T[], noise: BotNoise, rng: () => number): T | null {
  if (ranked.length === 0) return null;
  const sorted = [...ranked].sort((a, b) => b.value - a.value);
  if (noise.mistakeRate <= 0 || sorted.length === 1 || rng() >= noise.mistakeRate) return sorted[0]!;
  const reach = Math.min(noise.mistakeDepth, sorted.length - 1);
  return sorted[1 + Math.floor(rng() * reach)]!;
}

/* Copies of each tile that `viewer` can see outside their own concealed hand: every discard, the
 * viewer's own melds (`ownMelds`, which may be hypothetical), and other seats' melds as the table
 * sees them. A concealed gang shows only the tiles `knownConcealedGangTiles` allows. */
export function visibleTileCounts(state: GameState, viewer: Seat, ownMelds: readonly MeldedSet[]): Uint8Array {
  const seen = new Uint8Array(TILE_TYPE_COUNT);
  for (const [owner, player] of state.players.entries()) {
    for (const tile of player.discards) seen[tile]!++;
    if (owner === viewer) {
      for (const meld of ownMelds) for (const tile of meld.tiles) seen[tile]!++;
    } else {
      for (const meld of player.melds) {
        for (const tile of meld.exposed ? meld.tiles : knownConcealedGangTiles(state.ruleset, meld)) seen[tile]!++;
      }
    }
  }
  return seen;
}

/* Shape of a hand as a learned discard model sees it: tiles with no partner, pairs, the share of
 * suited tiles in the largest suit, honors held, and that suit. */
export function handShape(after: Uint8Array): { isolated: number; pairs: number; suitShare: number; honors: number; dominantSuit: number } {
  let isolated = 0;
  let pairs = 0;
  let honors = 0;
  const suitTiles = [0, 0, 0];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = after[tile]!;
    if (count === 0) continue;
    if (count >= 2) pairs++;
    if (tile >= 27) {
      honors += count;
      if (count === 1) isolated++;
      continue;
    }
    suitTiles[Math.floor(tile / 9)]! += count;
    if (count === 1 && !isRelevantNeighbor(after, tile)) isolated++;
  }
  const suited = suitTiles[0]! + suitTiles[1]! + suitTiles[2]!;
  const dominantSuit = suitTiles.indexOf(Math.max(...suitTiles));
  return { isolated, pairs, suitShare: suited === 0 ? 0 : Math.max(...suitTiles) / suited, honors, dominantSuit };
}

/* Whether a suited tile has a neighbor within two ranks. */
function isRelevantNeighbor(counts: ArrayLike<number>, tile: TileId): boolean {
  const rank = tile % 9;
  for (let offset = -2; offset <= 2; offset++) {
    const rankAt = rank + offset;
    if (offset !== 0 && rankAt >= 0 && rankAt < 9 && counts[tile + offset]! > 0) return true;
  }
  return false;
}

