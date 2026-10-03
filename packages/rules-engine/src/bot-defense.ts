import type { GameState, Seat } from "./state.js";
import { COPIES_PER_TILE, TILE_TYPE_COUNT, isSuited, rankOf, type TileId } from "./tiles.js";

/* Chance that discarding a tile lets one opponent win on it, as a logistic model of what that
 * opponent and the tile show: exposed melds, how long the hand has run, the kind of tile, whether
 * they discarded it or its run partners, how many copies remain, and a one-suit hint from their
 * melds. `scripts/fit-defense.mjs` fits the weights from self-play and prints them in this form. */

export const DEFENSE_FEATURES = [
  "melds1", "melds2", "melds3",
  "turn6", "turn10", "turn14", "turn18",
  "honor", "terminal", "twoEight",
  "ownDiscard", "suji1", "suji2",
  "unseen1", "unseen2",
  "flushSuit", "flushOther", "flushHonor",
] as const;

/* Intercept first, then one weight per feature. */
export const DEFENSE_WEIGHTS: readonly number[] = [-8.121, 0.037, 0.740, 1.763, 0.488, 1.375, 1.363, 0.857, -1.645, -0.195, -0.207, -1.509, -0.148, -0.052, -0.915, -0.440, 0.733, -2.859, 0.284];

const TURN_STEPS = [6, 10, 14, 18];

function flushSuitOf(melds: GameState["players"][number]["melds"]): number | null {
  let suit: number | null = null;
  for (const meld of melds) {
    const tile = meld.tiles[0]!;
    if (!isSuited(tile)) continue;
    const meldSuit = Math.floor(tile / 9);
    if (suit !== null && suit !== meldSuit) return null;
    suit = meldSuit;
  }
  return suit;
}

/* Feature vector for `opponent` receiving `tile`, given `unseen` copies outside the discarder's hand
 * and the public piles. */
export function defenseFeatures(state: GameState, opponent: Seat, tile: TileId, unseen: number): number[] {
  const player = state.players[opponent]!;
  const melds = player.melds.length;
  const turn = player.discards.length + melds;
  const suited = isSuited(tile);
  const rank = suited ? rankOf(tile) : 0;
  const discarded = (t: TileId) => player.discards.includes(t);
  const suji = suited ? (rank > 3 && discarded(tile - 3) ? 1 : 0) + (rank < 7 && discarded(tile + 3) ? 1 : 0) : 0;
  const flush = flushSuitOf(player.melds);
  const features: Record<(typeof DEFENSE_FEATURES)[number], number> = {
    melds1: melds === 1 ? 1 : 0,
    melds2: melds === 2 ? 1 : 0,
    melds3: melds >= 3 ? 1 : 0,
    turn6: turn >= TURN_STEPS[0]! ? 1 : 0,
    turn10: turn >= TURN_STEPS[1]! ? 1 : 0,
    turn14: turn >= TURN_STEPS[2]! ? 1 : 0,
    turn18: turn >= TURN_STEPS[3]! ? 1 : 0,
    honor: suited ? 0 : 1,
    terminal: suited && (rank === 1 || rank === 9) ? 1 : 0,
    twoEight: suited && (rank === 2 || rank === 8) ? 1 : 0,
    ownDiscard: discarded(tile) ? 1 : 0,
    suji1: suji === 1 ? 1 : 0,
    suji2: suji === 2 ? 1 : 0,
    unseen1: unseen === 1 ? 1 : 0,
    unseen2: unseen === 2 ? 1 : 0,
    flushSuit: flush !== null && suited && Math.floor(tile / 9) === flush ? 1 : 0,
    flushOther: flush !== null && suited && Math.floor(tile / 9) !== flush ? 1 : 0,
    flushHonor: flush !== null && !suited ? 1 : 0,
  };
  return DEFENSE_FEATURES.map((name) => features[name]);
}

/* Copies of `tile` that may sit in opponents' hands or the wall, for a seat holding `concealed`. */
export function unseenCopies(state: GameState, concealed: ArrayLike<number>, tile: TileId): number {
  let seen = concealed[tile]!;
  for (const player of state.players) {
    for (const discarded of player.discards) if (discarded === tile) seen++;
    for (const meld of player.melds) if (meld.exposed) for (const t of meld.tiles) if (t === tile) seen++;
  }
  return Math.max(0, COPIES_PER_TILE - seen);
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/* A function giving the chance that `tile` deals in, for this seat holding `concealed`. */
export function dealInRisk(
  state: GameState,
  seat: Seat,
  concealed: ArrayLike<number>,
  weights: readonly number[] = DEFENSE_WEIGHTS,
): (tile: TileId) => number {
  const opponents = ([0, 1, 2, 3] as Seat[]).filter((other) => other !== seat);
  return (tile) => {
    const unseen = unseenCopies(state, concealed, tile);
    if (unseen === 0) return 0;
    let safe = 1;
    for (const opponent of opponents) {
      const features = defenseFeatures(state, opponent, tile, unseen);
      let score = weights[0]!;
      for (let i = 0; i < features.length; i++) score += weights[i + 1]! * features[i]!;
      safe *= 1 - sigmoid(score);
    }
    return 1 - safe;
  };
}
