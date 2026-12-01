import { NO_NOISE, type BotLevel, type BotNoise } from "./bot-levels.js";
import { chooseRanked, visibleTileCounts } from "./bot-support.js";
import { scoreClassicalLosingHand } from "./classical-scoring.js";
import { calculateShanten } from "./shanten.js";
import { seatWindOf, type Action, type GameState, type MeldedSet, type Seat } from "./state.js";
import { COPIES_PER_TILE, TILE_TYPE_COUNT, isHonor, suitOf, type TileId } from "./tiles.js";

/* Classical bots weigh speed against value. A hand's value is what it scores as it stands, which a
 * losing hand also collects, grown by the multipliers it can still reach: staying concealed and
 * holding to one suit. Only the bot's own tiles and the table's visible ones are read. */

export interface ClassicalStyle {
  /* Weight of log2(unseen improving tiles + 1) against one step of distance to a complete hand. */
  outsWeight: number;
  /* Weight of log2(hand value). */
  valueWeight: number;
  noise: BotNoise;
}

export const CLASSICAL_LEVEL_STYLES: Record<BotLevel, ClassicalStyle> = {
  easy: { outsWeight: 0.15, valueWeight: 0, noise: { mistakeRate: 0.35, mistakeDepth: 4, claimMissRate: 0.3 } },
  medium: { outsWeight: 0.15, valueWeight: 0.35, noise: { mistakeRate: 0.12, mistakeDepth: 3, claimMissRate: 0.1 } },
  hard: { outsWeight: 0.15, valueWeight: 0.8, noise: NO_NOISE },
  // Classical offers no expert level; clampBotLevel maps it to hard.
  expert: { outsWeight: 0.15, valueWeight: 0.8, noise: NO_NOISE },
};

function shanten(counts: Uint8Array, melds: number): number {
  return calculateShanten(counts, melds, false);
}

function improvingCopies(seen: Uint8Array, counts: Uint8Array, melds: number): number {
  const current = shanten(counts, melds);
  let copies = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const unseen = COPIES_PER_TILE - seen[tile]! - counts[tile]!;
    if (unseen <= 0) continue;
    counts[tile]!++;
    if (shanten(counts, melds) < current) copies += unseen;
    counts[tile]!--;
  }
  return copies;
}

/* Multipliers still reachable: fully concealed, and one suit with or without honors, partly
 * credited while a tile or two of other suits remain. */
function reachableDoubles(concealed: Uint8Array, melds: readonly MeldedSet[]): number {
  let doubles = melds.every((m) => !m.exposed) ? 1 : 0;
  const suits = [0, 0, 0];
  let honors = 0;
  const count = (tile: TileId, n: number) => {
    if (isHonor(tile)) honors += n;
    else suits[["wan", "tiao", "tong"].indexOf(suitOf(tile))]! += n;
  };
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) if (concealed[tile]) count(tile, concealed[tile]!);
  for (const meld of melds) for (const tile of meld.tiles) count(tile, 1);
  const dominant = Math.max(...suits);
  const offSuit = suits.reduce((a, b) => a + b, 0) - dominant;
  const flush = honors === 0 ? 3 : 1;
  if (offSuit === 0) doubles += flush;
  else if (offSuit === 1) doubles += flush * 0.5;
  else if (offSuit === 2) doubles += flush * 0.25;
  return doubles;
}

function handValue(state: GameState, seat: Seat, concealed: Uint8Array, melds: readonly MeldedSet[]): number {
  const score = scoreClassicalLosingHand({
    concealed,
    melds,
    flowers: state.players[seat]!.flowers,
    seatWind: seatWindOf(seat, state.dealer),
    prevalentWind: state.prevalentWind,
    limit: Infinity,
  });
  return (score.points + 20) * 2 ** (score.doubles + reachableDoubles(concealed, melds));
}

interface Ranked {
  tile: TileId;
  value: number;
}

/* A waiting-size hand: closer to complete, more improving tiles, and more value are all better. */
function evaluate(state: GameState, seat: Seat, concealed: Uint8Array, melds: readonly MeldedSet[], seen: Uint8Array, style: ClassicalStyle): number {
  const distance = shanten(concealed, melds.length);
  const outs = improvingCopies(seen, concealed, melds.length);
  const value = style.valueWeight > 0 ? Math.log2(handValue(state, seat, concealed, melds)) : 0;
  return -distance + style.outsWeight * Math.log2(outs + 1) + style.valueWeight * value;
}

function rankDiscards(state: GameState, seat: Seat, concealed: Uint8Array, melds: readonly MeldedSet[], tiles: readonly TileId[], style: ClassicalStyle): Ranked[] {
  const seen = visibleTileCounts(state, seat, melds);
  return tiles.map((tile) => {
    const after = Uint8Array.from(concealed);
    after[tile]!--;
    // Higher tile ids are honors, the easier discards when everything else is equal.
    return { tile, value: evaluate(state, seat, after, melds, seen, style) + tile * 1e-6 };
  });
}

const best = (ranked: Ranked[]) => ranked.reduce<Ranked | null>((a, b) => (!a || b.value > a.value ? b : a), null);

export function bestClassicalDiscard(state: GameState, seat: Seat, discardTiles: readonly TileId[], style: ClassicalStyle, rng: () => number): TileId | null {
  const player = state.players[seat]!;
  return chooseRanked(rankDiscards(state, seat, player.concealed, player.melds, discardTiles, style), style.noise, rng)?.tile ?? null;
}

/* A chi or peng whose best following discard is worth more than keeping the hand as it is; losing
 * the concealed multiplier counts against it. */
export function classicalClaim(state: GameState, seat: Seat, claims: Extract<Action, { type: "claim" }>[], style: ClassicalStyle, rng: () => number): Extract<Action, { type: "claim" }> | null {
  if (!state.lastDiscard || rng() < style.noise.claimMissRate) return null;
  const player = state.players[seat]!;
  const keep = evaluate(state, seat, player.concealed, player.melds, visibleTileCounts(state, seat, player.melds), style);
  let choice: { action: Extract<Action, { type: "claim" }>; value: number } | null = null;
  for (const action of claims) {
    const concealed = Uint8Array.from(player.concealed);
    concealed[state.lastDiscard.tile]!++;
    for (const tile of action.meld) concealed[tile]!--;
    const kind = action.meld.length === 4 ? "gang" : action.meld[0] === action.meld[1] ? "peng" : "chi";
    const melds: MeldedSet[] = [...player.melds, { kind, tiles: action.meld, exposed: true }];
    const options: TileId[] = [];
    for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) if (concealed[tile]! > 0) options.push(tile);
    const after = best(rankDiscards(state, seat, concealed, melds, options, style));
    if (after && after.value > keep && (!choice || after.value > choice.value)) choice = { action, value: after.value };
  }
  return choice?.action ?? null;
}
