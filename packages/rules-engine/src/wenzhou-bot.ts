import type { BotLevel, BotNoise } from "./bot-levels.js";
import { atLeast, chooseRanked, isRelevant, shapedDistance, visibleTileCounts } from "./bot-support.js";
import { currentWaits, waitsAfterDiscard, type WaitInfo } from "./hints.js";
import type { MeldShapes } from "./shanten.js";
import type { Action, GameState, MeldedSet, Seat, WenzhouGameState } from "./state.js";
import { COPIES_PER_TILE, TILE_TYPE_COUNT, isHonor, isTerminal, rankOf, type TileId } from "./tiles.js";
import { WHITE_DRAGON, foldCaishen } from "./wenzhou.js";
import { tilesRemaining } from "./wall.js";

/* Each discard is scored by the best hand it keeps open: the chance of finishing in the draws left,
 * times what the finished hand pays, plus the Caishen Qian bounty of the jokers it keeps. A hand
 * with no physical joker can score Hard or Double-Limit, so a joker trades speed for payoff. */
export interface WenzhouStyle extends BotNoise {
  /* Chance of finishing at which the dealer raises with Maidi. */
  stakeThreshold: number;
  /* Chance of finishing at which a non-dealer counters with Dingdi. */
  counterThreshold: number;
  /* How much better a claimed hand must score than the hand as held. */
  claimRatio: number;
  /* Draws the bot expects to have before someone else ends the hand. */
  patience: number;
}

export const WENZHOU_LEVEL_STYLES: Record<BotLevel, WenzhouStyle> = {
  expert: { stakeThreshold: 0.6, counterThreshold: 0.6, claimRatio: 1, patience: 16, mistakeRate: 0, mistakeDepth: 0, claimMissRate: 0 },
  hard: { stakeThreshold: 0.6, counterThreshold: 0.6, claimRatio: 1, patience: 16, mistakeRate: 0, mistakeDepth: 0, claimMissRate: 0 },
  medium: { stakeThreshold: 0.8, counterThreshold: 0.8, claimRatio: 1, patience: 14, mistakeRate: 0.2, mistakeDepth: 3, claimMissRate: 0.05 },
  easy: { stakeThreshold: 2, counterThreshold: 2, claimRatio: 1, patience: 12, mistakeRate: 0.4, mistakeDepth: 4, claimMissRate: 0.1 },
};

export const DEFAULT_WENZHOU_STYLE = WENZHOU_LEVEL_STYLES.hard;

type Kind = "joker" | "clean" | "triplets";

const ANY: MeldShapes = { sequences: true, triplets: true };
const TRIPLETS: MeldShapes = { sequences: false, triplets: true };

/* Worth of a finished hand in stakes. A self-draw pays three stakes and a discard win one, each
 * times the tier: Soft 1, Hard 2 (a self-draw is always at least Hard), Double-Limit 4. */
const ZIMO_SHARE = 0.4;
const worthOf = (zimoMultiplier: number, discardMultiplier: number) =>
  ZIMO_SHARE * 3 * zimoMultiplier + (1 - ZIMO_SHARE) * discardMultiplier;
const SOFT_WORTH = worthOf(2, 1);
const HARD_WORTH = worthOf(2, 2);
const ALL_TRIPLETS_WORTH = worthOf(4, 4);
/* Each held joker collects one stake from each other seat. */
const JOKER_BOUNTY = 3;
/* A ready hand also wins on three opponents' discards. */
const READY_HIT_FACTOR = 2;
/* Tiles outside this seat's view besides the wall: the three other concealed hands. */
const HIDDEN_HAND_TILES = 48;

type WenzhouState = WenzhouGameState & GameState;

interface Context {
  state: WenzhouState;
  style: WenzhouStyle;
  joker: TileId;
  melds: readonly MeldedSet[];
  target: number;
  publicSeen: Uint8Array;
  tiers: boolean;
  meldedJokers: number;
  /* Exposed melds that leave All Triplets possible. */
  tripletsOpen: boolean;
  draws: number;
  hidden: number;
}

function makeContext(state: WenzhouState, seat: Seat, melds: readonly MeldedSet[], style: WenzhouStyle): Context {
  const joker = state.wenzhou.jokerTile;
  const publicSeen = visibleTileCounts(state, seat, melds);
  // The revealed indicator is out of play.
  publicSeen[joker]!++;
  const meldedJokers = melds.reduce((sum, meld) => sum + meld.tiles.filter((tile) => tile === joker).length, 0);
  const wall = Math.max(tilesRemaining(state), 0);
  return {
    state, style, joker, melds, target: 5 - melds.length, publicSeen, tiers: state.wenzhou.rules.scoringTiers, meldedJokers,
    tripletsOpen: melds.every((meld) => meld.kind !== "chi" && !meld.tiles.includes(joker)),
    draws: Math.min(Math.ceil(wall / 4), style.patience), hidden: wall + HIDDEN_HAND_TILES,
  };
}

function distanceFor(ctx: Context, kind: Kind, concealed: ArrayLike<number>): number {
  const { working, wildcards } = foldCaishen(concealed, ctx.joker);
  switch (kind) {
    case "joker":
      return Math.max(0, shapedDistance(working, ctx.target, ANY) - wildcards);
    case "clean":
      return shapedDistance(working, ctx.target, ANY);
    case "triplets":
      return wildcards > 0 ? Infinity : shapedDistance(working, ctx.target, TRIPLETS);
  }
}

interface PlanReading {
  kind: Kind;
  distance: number;
  worth: number;
}

/* Without scoring tiers a win counts once, so only speed matters. With them, the joker plan is
 * fastest, the clean plan avoids the Soft tier, and All Triplets pays Double-Limit. */
function readPlans(ctx: Context, concealed: ArrayLike<number>): PlanReading[] {
  const jokers = concealed[ctx.joker]!;
  if (!ctx.tiers) return [{ kind: "joker", distance: distanceFor(ctx, "joker", concealed), worth: 1 }];
  const cleanPossible = ctx.meldedJokers === 0;
  const readings: PlanReading[] = [
    { kind: "joker", distance: distanceFor(ctx, "joker", concealed), worth: jokers === 0 && cleanPossible ? HARD_WORTH : SOFT_WORTH },
  ];
  if (jokers > 0 && cleanPossible) readings.push({ kind: "clean", distance: distanceFor(ctx, "clean", concealed), worth: HARD_WORTH });
  if (jokers === 0 && ctx.tripletsOpen) readings.push({ kind: "triplets", distance: distanceFor(ctx, "triplets", concealed), worth: ALL_TRIPLETS_WORTH });
  return readings;
}

/* Copies of tiles that would bring a plan one step closer, counting only unseen ones. */
function improvingCopies(ctx: Context, kind: Kind, concealed: Uint8Array, distance: number, extraSeen: TileId | null): number {
  const { working } = foldCaishen(concealed, ctx.joker);
  let copies = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const live = COPIES_PER_TILE - ctx.publicSeen[tile]! - concealed[tile]! - (tile === extraSeen ? 1 : 0);
    if (live <= 0) continue;
    const identity = tile === WHITE_DRAGON && ctx.joker !== WHITE_DRAGON ? ctx.joker : tile;
    const relevant = tile === ctx.joker ? kind === "joker" : isRelevant(working, identity);
    if (!relevant) continue;
    concealed[tile]!++;
    const next = distanceFor(ctx, kind, concealed);
    concealed[tile]!--;
    if (next < distance) copies += live;
  }
  return copies;
}

/* Winning tiles with the average worth a win on them carries. */
function waitSummary(ctx: Context, waits: WaitInfo[]): { copies: number; worth: number } {
  let copies = 0;
  let worth = 0;
  for (const wait of waits) {
    const value = ctx.tiers && wait.wenzhou
      ? worthOf(wait.wenzhou.selfDrawTier.multiplier, wait.wenzhou.discardTier.multiplier)
      : 1;
    copies += wait.remaining;
    worth += wait.remaining * value;
  }
  return { copies, worth: copies > 0 ? worth / copies : 0 };
}

/* Small preference for discarding tiles that join few hands. Jokers and Caishen are kept. */
function keepValue(tile: TileId, ctx: Context): number {
  if (tile === ctx.joker) return 4;
  if (tile === WHITE_DRAGON) return 3;
  if (isHonor(tile)) return 0;
  if (isTerminal(tile)) return 0.5;
  return 1 + (4 - Math.abs(rankOf(tile) - 5)) / 10;
}

interface Valued {
  value: number;
  /* The best plan's chance of finishing. */
  chance: number;
}

/* Value of a hand of 16 tiles. `reach` limits the plans examined to the ones this hand keeps at
 * their closest. */
function handValue(
  ctx: Context,
  concealed: Uint8Array,
  extraSeen: TileId | null,
  readings: PlanReading[],
  waits: () => WaitInfo[],
  reach?: Map<Kind, number>,
): Valued {
  const bounty = ctx.state.wenzhou.rules.caishenQian ? (concealed[ctx.joker]! + ctx.meldedJokers) * JOKER_BOUNTY : 0;
  let best = 0;
  let chance = 0;
  if (readings.some((r) => r.distance === 0)) {
    const { copies, worth } = waitSummary(ctx, waits());
    chance = atLeast(1, ctx.draws, Math.min(1, (READY_HIT_FACTOR * copies) / ctx.hidden));
    best = chance * worth;
  }
  for (const reading of readings) {
    if (reading.distance === 0 || reading.distance === Infinity) continue;
    if (reach && reading.distance > reach.get(reading.kind)!) continue;
    const live = improvingCopies(ctx, reading.kind, concealed, reading.distance, extraSeen);
    const reachChance = atLeast(reading.distance + 1, ctx.draws, live / ctx.hidden);
    const reachValue = reachChance * reading.worth;
    if (reachValue > best) {
      best = reachValue;
      chance = reachChance;
    }
  }
  return { value: bounty + best, chance };
}

function withHand(state: WenzhouState, seat: Seat, concealed: Uint8Array, melds: readonly MeldedSet[]): WenzhouState {
  const players = state.players.map((p, index) => (index === seat ? { ...p, concealed, melds: [...melds] } : p)) as typeof state.players;
  return { ...state, players };
}

interface RankedDiscard {
  tile: TileId;
  value: number;
}

function rankDiscards(
  state: WenzhouState,
  seat: Seat,
  concealed: Uint8Array,
  melds: readonly MeldedSet[],
  legalTiles: readonly TileId[],
  style: WenzhouStyle,
): RankedDiscard[] {
  const hypothetical = withHand(state, seat, concealed, melds);
  const ctx = makeContext(hypothetical, seat, melds, style);
  const options = legalTiles.filter((tile) => concealed[tile]! > 0).map((tile) => {
    const after = Uint8Array.from(concealed);
    after[tile]!--;
    return { tile, after, readings: readPlans(ctx, after) };
  });
  const reach = new Map<Kind, number>();
  for (const { readings } of options) {
    for (const { kind, distance } of readings) reach.set(kind, Math.min(reach.get(kind) ?? Infinity, distance));
  }
  return options.map(({ tile, after, readings }) => ({
    tile,
    value: handValue(ctx, after, tile, readings, () => waitsAfterDiscard(hypothetical, seat, tile), reach).value - 1e-4 * keepValue(tile, ctx),
  }));
}

function best(ranked: RankedDiscard[]): RankedDiscard | null {
  let top: RankedDiscard | null = null;
  for (const entry of ranked) if (top === null || entry.value > top.value) top = entry;
  return top;
}

/* Every legal discard with its value under the plan evaluation, for tools that compare policies. */
export function rankWenzhouDiscards(
  state: GameState,
  seat: Seat,
  legalTiles: readonly TileId[],
  style: WenzhouStyle = DEFAULT_WENZHOU_STYLE,
): { tile: TileId; value: number }[] {
  if (state.ruleset !== "wenzhou") return [];
  const player = state.players[seat]!;
  return rankDiscards(state, seat, player.concealed, player.melds, legalTiles, style);
}

export function bestWenzhouDiscard(
  state: GameState,
  seat: Seat,
  legalTiles: readonly TileId[],
  style: WenzhouStyle = DEFAULT_WENZHOU_STYLE,
  rng: () => number = Math.random,
): TileId | null {
  if (state.ruleset !== "wenzhou") return null;
  const player = state.players[seat]!;
  return chooseRanked(rankDiscards(state, seat, player.concealed, player.melds, legalTiles, style), style, rng)?.tile ?? null;
}

/* The claim worth making, or null to pass. `kind` is the family of claim the seat was offered. */
export function wenzhouClaim(
  state: GameState,
  seat: Seat,
  claims: Extract<Action, { type: "claim" }>[],
  kind: "chi" | "peng",
  style: WenzhouStyle = DEFAULT_WENZHOU_STYLE,
  rng: () => number = Math.random,
): Extract<Action, { type: "claim" }> | null {
  if (state.ruleset !== "wenzhou" || !state.lastDiscard) return null;
  const player = state.players[seat]!;
  const claimed = state.lastDiscard.tile;

  const heldCtx = makeContext(state, seat, player.melds, style);
  const held = handValue(heldCtx, player.concealed, null, readPlans(heldCtx, player.concealed), () => currentWaits(state, seat)).value;

  let choice: Extract<Action, { type: "claim" }> | null = null;
  let bestValue = held * style.claimRatio;
  for (const claim of claims) {
    if (claim.meld.length !== 3) continue;
    const concealed = Uint8Array.from(player.concealed);
    let usedClaimed = false;
    for (const tile of claim.meld) {
      if (tile === claimed && !usedClaimed) usedClaimed = true;
      else concealed[tile]!--;
    }
    const meld: MeldedSet = { kind, tiles: claim.meld, exposed: true };
    const legal = Array.from({ length: TILE_TYPE_COUNT }, (_, tile) => tile).filter((tile) => concealed[tile]! > 0);
    const top = best(rankDiscards(state, seat, concealed, [...player.melds, meld], legal, style));
    if (top && top.value > bestValue) {
      bestValue = top.value;
      choice = claim;
    }
  }
  return choice !== null && rng() < style.claimMissRate ? null : choice;
}

/* The dealer's chance of finishing the dealt hand, which decides Maidi. */
export function wenzhouFinishChance(state: GameState, seat: Seat, style: WenzhouStyle = DEFAULT_WENZHOU_STYLE): number {
  if (state.ruleset !== "wenzhou") return 0;
  const player = state.players[seat]!;
  const ctx = makeContext(state, seat, player.melds, style);
  return handValue(ctx, player.concealed, null, readPlans(ctx, player.concealed), () => currentWaits(state, seat)).chance;
}

