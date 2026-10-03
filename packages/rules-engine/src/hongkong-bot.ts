import { lockedInFan } from "./hongkong-scoring.js";
import { currentWaits, waitsAfterDiscard, type WaitInfo } from "./hints.js";
import { dealInRisk } from "./bot-defense.js";
import { EXPERT_SCALES, EXPERT_WEIGHTS } from "./hongkong-expert-weights.js";
import type { BotLevel, BotNoise } from "./bot-levels.js";
import { atLeast, chooseRanked, isRelevant, shapedDistance, visibleTileCounts } from "./bot-support.js";
import type { MeldShapes } from "./shanten.js";
import { seatWindOf, type Action, type GameState, type MeldedSet, type Seat } from "./state.js";
import { COPIES_PER_TILE, TILE_TYPE_COUNT, isDragon, isHonor, isSuited, isTerminal, isWind, rankOf, windOf, type TileId } from "./tiles.js";
import { tilesRemaining } from "./wall.js";
import { meetsMinFan } from "./win.js";

/* Each discard is scored by the best hand plan it keeps open: the chance of finishing that plan in
 * the draws left, times what it pays. A suit or all-pengs plan therefore competes with a quick
 * flat hand from the first discard, and loses only when it is too far from complete. */
export interface HongKongStyle extends BotNoise {
  /* Worth of each fan above the table minimum, as a multiplier. 2 matches the points table; lower
   * values play for quicker, cheaper hands. */
  payoffGrowth: number;
  /* Share of the concealed tiles a suit plan needs before it is considered. */
  planShare: number;
  /* How much better a claimed hand must score than the hand as held. */
  claimRatio: number;
  /* Draws the bot expects to have before someone else ends the hand; fewer favors quick hands. */
  patience: number;
  /* Choose discards with the model fitted on simulated outcomes instead of the plan value alone. */
  learned: boolean;
}

export const HONGKONG_LEVEL_STYLES: Record<BotLevel, HongKongStyle> = {
  expert: { payoffGrowth: 1.6, planShare: 0.4, claimRatio: 1.15, patience: 14, learned: true, mistakeRate: 0, mistakeDepth: 0, claimMissRate: 0 },
  hard: { payoffGrowth: 1.6, planShare: 0.4, claimRatio: 1.15, patience: 14, learned: false, mistakeRate: 0, mistakeDepth: 0, claimMissRate: 0 },
  medium: { payoffGrowth: 1.3, planShare: 0.5, claimRatio: 1.2, patience: 12, learned: false, mistakeRate: 0.12, mistakeDepth: 3, claimMissRate: 0.12 },
  easy: { payoffGrowth: 1.1, planShare: 0.6, claimRatio: 1.3, patience: 10, learned: false, mistakeRate: 0.3, mistakeDepth: 4, claimMissRate: 0.3 },
};

export const DEFAULT_HONGKONG_STYLE = HONGKONG_LEVEL_STYLES.hard;

interface Plan {
  suit: number | null;
  pure: boolean;
  shapes: MeldShapes;
  shapeFan: number;
}

const ANY: MeldShapes = { sequences: true, triplets: true };
const RUNS: MeldShapes = { sequences: true, triplets: false };
const TRIPLETS: MeldShapes = { sequences: false, triplets: true };

const MIXED_SUIT_FAN = 3;
const PURE_SUIT_FAN = 7;
const ALL_CHI_FAN = 1;
const ALL_PENGS_FAN = 3;

const MAX_PAYOFF_FAN = 8;
/* A hand no plan can take to the minimum still prefers the nearer shape, at a fraction of a win. */
const UNQUALIFIED_PAYOFF = 0.05;
/* A win that needs the self-draw only counts for part of a copy. */
const SELF_DRAW_ONLY_WEIGHT = 0.4;
/* A ready hand also wins on three opponents' discards. */
const READY_HIT_FACTOR = 2;
/* Tiles outside this seat's view besides the wall: the three other concealed hands. */
const HIDDEN_HAND_TILES = 39;

function planContains(plan: Plan, tile: TileId): boolean {
  if (plan.suit === null) return true;
  return isSuited(tile) ? Math.floor(tile / 9) === plan.suit : !plan.pure;
}

function meldFits(plan: Plan, meld: Pick<MeldedSet, "kind" | "tiles">): boolean {
  if (!meld.tiles.every((tile) => planContains(plan, tile))) return false;
  return meld.kind === "chi" ? plan.shapes.sequences : plan.shapes.triplets;
}

/* Fan for a seat-wind, prevalent-wind or dragon pair or triplet the hand could complete. */
function honorFan(tile: TileId, seatWind: string, prevalentWind: string): number {
  if (isDragon(tile)) return 1;
  if (!isWind(tile)) return 0;
  return (windOf(tile) === seatWind ? 1 : 0) + (windOf(tile) === prevalentWind ? 1 : 0);
}

type HongKongState = GameState & { ruleset: "hongkong" };

interface Context {
  state: HongKongState;
  style: HongKongStyle;
  melds: readonly MeldedSet[];
  plans: Plan[];
  /* Copies visible to everyone: discards and every exposed or own meld. */
  publicSeen: Uint8Array;
  seatWind: string;
  prevalentWind: string;
  lockedFan: number;
  fullyConcealed: boolean;
  /* This seat's remaining draws, and the tiles a draw could be. */
  draws: number;
  hidden: number;
}

function allPlans(): Plan[] {
  const plans: Plan[] = [];
  for (const [shapes, shapeFan] of [[ANY, 0], [RUNS, ALL_CHI_FAN], [TRIPLETS, ALL_PENGS_FAN]] as const) {
    plans.push({ suit: null, pure: false, shapes, shapeFan });
    for (let suit = 0; suit < 3; suit++) {
      plans.push({ suit, pure: false, shapes, shapeFan });
      plans.push({ suit, pure: true, shapes, shapeFan });
    }
  }
  return plans;
}

function pairTypes(concealed: ArrayLike<number>): number {
  let pairs = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) if (concealed[tile]! >= 2) pairs++;
  return pairs;
}

/* Plans the current hand could still follow. The exposed melds must fit, and the concealed tiles
 * must already lean toward the plan, which keeps the distance searches few. */
function candidatePlans(concealed: ArrayLike<number>, melds: readonly MeldedSet[], planShare: number): Plan[] {
  const total = Array.from(concealed).reduce((sum, n) => sum + n, 0);
  const target = 4 - melds.length;
  return allPlans().filter((plan) => {
    if (!melds.every((meld) => meldFits(plan, meld))) return false;
    if (plan.suit !== null) {
      let inPlan = 0;
      for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) if (planContains(plan, tile)) inPlan += concealed[tile]!;
      if (inPlan < Math.ceil(total * planShare)) return false;
    }
    if (!plan.shapes.sequences && pairTypes(concealed) < Math.max(target - 1, 2)) return false;
    return true;
  });
}

function planFan(ctx: Context, plan: Plan, concealed: ArrayLike<number>): number {
  let fan = ctx.lockedFan + plan.shapeFan + 1;
  if (ctx.fullyConcealed) fan += 1;
  if (plan.suit !== null) fan += plan.pure ? PURE_SUIT_FAN : MIXED_SUIT_FAN;
  if (plan.shapes.triplets) {
    for (let tile = 27; tile < 34; tile++) {
      if (concealed[tile]! >= 2 && planContains(plan, tile)) fan += honorFan(tile, ctx.seatWind, ctx.prevalentWind);
    }
  }
  return fan;
}

function payoff(ctx: Context, fan: number): number {
  return ctx.style.payoffGrowth ** Math.min(Math.max(fan - ctx.state.hongKong.minFan, 0), MAX_PAYOFF_FAN);
}

function makeContext(state: HongKongState, seat: Seat, concealed: ArrayLike<number>, melds: readonly MeldedSet[], style: HongKongStyle): Context {
  const player = state.players[seat]!;
  const publicSeen = visibleTileCounts(state, seat, melds);
  const seatWind = seatWindOf(seat, state.dealer);
  const wall = Math.max(tilesRemaining(state), 0);
  return {
    state, style, melds, plans: candidatePlans(concealed, melds, style.planShare), publicSeen, seatWind,
    prevalentWind: state.prevalentWind, lockedFan: lockedInFan(melds, player.flowers, seatWind, state.prevalentWind).fan,
    fullyConcealed: melds.every((meld) => !meld.exposed), draws: Math.min(Math.ceil(wall / 4), style.patience), hidden: wall + HIDDEN_HAND_TILES,
  };
}

function masked(plan: Plan, concealed: ArrayLike<number>): Uint8Array {
  const counts = new Uint8Array(TILE_TYPE_COUNT);
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) if (planContains(plan, tile)) counts[tile] = concealed[tile]!;
  return counts;
}

interface PlanReading {
  plan: Plan;
  distance: number;
  /* Payoff multiplier of completing the plan. */
  worth: number;
}

/* Distance and worth of every plan that can reach the minimum fan. The unrestricted plan stands in,
 * worth little, when none can. */
function readPlans(ctx: Context, concealed: ArrayLike<number>): PlanReading[] {
  const target = 4 - ctx.melds.length;
  const { minFan } = ctx.state.hongKong;
  const readings: PlanReading[] = [];
  for (const plan of ctx.plans) {
    const fan = planFan(ctx, plan, concealed);
    if (minFan > 0 && fan < minFan) continue;
    readings.push({ plan, worth: payoff(ctx, fan), distance: shapedDistance(masked(plan, concealed), target, plan.shapes) });
  }
  if (readings.length > 0) return readings;
  const plan = ctx.plans.find((p) => p.suit === null && p.shapes === ANY) ?? allPlans()[0]!;
  return [{ plan, worth: UNQUALIFIED_PAYOFF, distance: shapedDistance(Uint8Array.from(concealed), target, ANY) }];
}

/* Copies of tiles that would bring `plan` one step closer, counting only unseen ones. */
function improvingCopies(ctx: Context, plan: Plan, concealed: Uint8Array, distance: number, extraSeen: TileId | null): number {
  const target = 4 - ctx.melds.length;
  const base = masked(plan, concealed);
  let copies = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (!planContains(plan, tile)) continue;
    const live = COPIES_PER_TILE - ctx.publicSeen[tile]! - concealed[tile]! - (tile === extraSeen ? 1 : 0);
    if (live <= 0 || !isRelevant(base, tile)) continue;
    base[tile]!++;
    const next = shapedDistance(base, target, plan.shapes);
    base[tile]!--;
    if (next < distance) copies += live;
  }
  return copies;
}

/* The copies of winning tiles that still count after the table minimum, and the payoff they carry
 * on average. A wait that qualifies only on a self-draw counts for part of a copy. */
function qualifiedWaits(ctx: Context, waits: WaitInfo[]): { copies: number; worth: number } {
  const { minFan } = ctx.state.hongKong;
  let copies = 0;
  let worth = 0;
  for (const wait of waits) {
    if (wait.fan === null) continue;
    const fan = wait.fan === "limit" ? 13 : wait.fan;
    if (meetsMinFan(wait.fan, minFan)) {
      copies += wait.remaining;
      worth += wait.remaining * payoff(ctx, fan);
    } else if (meetsMinFan(fan + 1, minFan)) {
      copies += wait.remaining * SELF_DRAW_ONLY_WEIGHT;
      worth += wait.remaining * SELF_DRAW_ONLY_WEIGHT * payoff(ctx, fan + 1);
    }
  }
  return { copies, worth: copies > 0 ? worth / copies : 0 };
}

/* Small preference for discarding tiles that join few hands: honors without fan value, then
 * terminals, then outer simples. */
function keepValue(tile: TileId, ctx: Context): number {
  if (isHonor(tile)) return honorFan(tile, ctx.seatWind, ctx.prevalentWind) > 0 ? 1 : 0;
  if (isTerminal(tile)) return 0.5;
  return 1 + (4 - Math.abs(rankOf(tile) - 5)) / 10;
}

/* Value of a hand of 13 tiles: the best plan's chance of finishing times its worth. `reach` limits
 * the plans examined to the ones this hand keeps at their closest. */
function handValue(
  ctx: Context,
  concealed: Uint8Array,
  extraSeen: TileId | null,
  readings: PlanReading[],
  waits: () => WaitInfo[],
  reach?: Map<Plan, number>,
): number {
  let best = 0;
  if (readings.some((r) => r.distance === 0 && r.worth > UNQUALIFIED_PAYOFF)) {
    const { copies, worth } = qualifiedWaits(ctx, waits());
    best = atLeast(1, ctx.draws, Math.min(1, (READY_HIT_FACTOR * copies) / ctx.hidden)) * worth;
  }
  for (const reading of readings) {
    if (reading.distance === 0) continue;
    if (reach && reading.distance > reach.get(reading.plan)!) continue;
    const live = improvingCopies(ctx, reading.plan, concealed, reading.distance, extraSeen);
    best = Math.max(best, atLeast(reading.distance + 1, ctx.draws, live / ctx.hidden) * reading.worth);
  }
  return best;
}

function withHand(state: HongKongState, seat: Seat, concealed: Uint8Array, melds: readonly MeldedSet[]): HongKongState {
  const players = state.players.map((p, index) => (index === seat ? { ...p, concealed, melds: [...melds] } : p)) as typeof state.players;
  return { ...state, players };
}

interface RankedDiscard {
  tile: TileId;
  value: number;
}

/* Value every legal discard from a 14-tile hand. A distance pass first records how close each plan
 * can stay; improving-tile counts are then computed only for the discards that keep a plan at its
 * closest. */
function rankDiscards(
  state: HongKongState,
  seat: Seat,
  concealed: Uint8Array,
  melds: readonly MeldedSet[],
  legalTiles: readonly TileId[],
  style: HongKongStyle,
): RankedDiscard[] {
  const hypothetical = withHand(state, seat, concealed, melds);
  const ctx = makeContext(hypothetical, seat, concealed, melds, style);
  const options = legalTiles.filter((tile) => concealed[tile]! > 0).map((tile) => {
    const after = Uint8Array.from(concealed);
    after[tile]!--;
    return { tile, after, readings: readPlans(ctx, after) };
  });
  const reach = new Map<Plan, number>();
  for (const { readings } of options) {
    for (const { plan, distance } of readings) reach.set(plan, Math.min(reach.get(plan) ?? Infinity, distance));
  }
  return options.map(({ tile, after, readings }) => ({
    tile,
    value: handValue(ctx, after, tile, readings, () => waitsAfterDiscard(hypothetical, seat, tile), reach) - 1e-4 * keepValue(tile, ctx),
  }));
}

function best(ranked: RankedDiscard[]): RankedDiscard | null {
  let top: RankedDiscard | null = null;
  for (const entry of ranked) if (top === null || entry.value > top.value) top = entry;
  return top;
}

/* What a learned discard model sees about a hand after a candidate discard. The model is fitted by
 * `scripts/fit-expert.mjs` and uses only this seat's own hand and public information. */
export const DISCARD_FEATURES = [
  "value", "logValue", "minDistance", "closeWorth", "highWorth", "plansWithin1", "live", "ready", "waitCopies",
  "risk", "honor", "terminal", "twoEight", "valuableHonor", "copiesHeld", "connected",
  "draws", "melds", "concealedHand", "lockedFan", "isolated", "pairs", "suitShare", "honors",
  "valueTimesDraws", "distanceTimesDraws", "inDominantSuit", "dominantTimesShare", "liveTimesDraws",
  "readyTimesDraws", "waitTimesDraws", "isolatedTimesDraws", "highWorthTimesDraws", "riskTimesDraws",
] as const;

/* Candidates the learned model chooses among; `scripts/label-discards.mjs` labels the same number. */
const LEARNED_CANDIDATES = 6;
const MAX_FEATURE_DISTANCE = 6;
const MAX_FEATURE_COPIES = 40;

function handShape(after: Uint8Array): { isolated: number; pairs: number; suitShare: number; honors: number; dominantSuit: number } {
  let isolated = 0;
  let pairs = 0;
  let honors = 0;
  const suitTiles = [0, 0, 0];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = after[tile]!;
    if (count === 0) continue;
    if (count >= 2) pairs++;
    if (!isSuited(tile)) {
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

export function hongKongDiscardFeatures(
  state: GameState,
  seat: Seat,
  legalTiles: readonly TileId[],
  style: HongKongStyle = DEFAULT_HONGKONG_STYLE,
): { tile: TileId; features: number[] }[] {
  if (state.ruleset !== "hongkong") return [];
  const player = state.players[seat]!;
  const { concealed, melds } = player;
  const ranked = rankDiscards(state, seat, concealed, melds, legalTiles, style);
  const hypothetical = withHand(state, seat, concealed, melds);
  const ctx = makeContext(hypothetical, seat, concealed, melds, style);
  const risk = dealInRisk(state, seat, concealed);
  return ranked.map(({ tile, value }) => {
    const after = Uint8Array.from(concealed);
    after[tile]!--;
    const readings = readPlans(ctx, after);
    const minDistance = Math.min(...readings.map((r) => r.distance));
    const close = readings.filter((r) => r.distance === minDistance);
    const leader = close.reduce((a, b) => (b.worth > a.worth ? b : a));
    const within = readings.filter((r) => r.distance <= minDistance + 1);
    const ready = minDistance === 0;
    const waits = ready ? qualifiedWaits(ctx, waitsAfterDiscard(hypothetical, seat, tile)) : { copies: 0, worth: 0 };
    const live = ready ? 0 : improvingCopies(ctx, leader.plan, after, minDistance, tile);
    const shape = handShape(after);
    let connected = 0;
    if (isSuited(tile)) {
      for (let offset = -2; offset <= 2; offset++) {
        const rankAt = (tile % 9) + offset;
        if (offset !== 0 && rankAt >= 0 && rankAt < 9 && after[tile + offset]! > 0) connected++;
      }
    }
    const rank = isSuited(tile) ? (tile % 9) + 1 : 0;
    const inDominant = isSuited(tile) && Math.floor(tile / 9) === shape.dominantSuit ? 1 : 0;
    const draws = ctx.draws;
    const distance = Math.min(minDistance, MAX_FEATURE_DISTANCE);
    const features: Record<(typeof DISCARD_FEATURES)[number], number> = {
      value, logValue: Math.log(0.05 + Math.max(value, 0)), minDistance: distance,
      closeWorth: leader.worth, highWorth: Math.max(...within.map((r) => r.worth)),
      plansWithin1: Math.min(within.length, 6), live: Math.min(live, MAX_FEATURE_COPIES), ready: ready && waits.copies > 0 ? 1 : 0,
      waitCopies: Math.min(waits.copies, 20), risk: 100 * risk(tile),
      honor: isSuited(tile) ? 0 : 1, terminal: rank === 1 || rank === 9 ? 1 : 0, twoEight: rank === 2 || rank === 8 ? 1 : 0,
      valuableHonor: !isSuited(tile) && honorFan(tile, ctx.seatWind, ctx.prevalentWind) > 0 ? 1 : 0,
      copiesHeld: concealed[tile]!, connected, draws: draws / 10, melds: melds.length, concealedHand: ctx.fullyConcealed ? 1 : 0,
      lockedFan: ctx.lockedFan, isolated: shape.isolated, pairs: shape.pairs, suitShare: shape.suitShare, honors: shape.honors,
      valueTimesDraws: value * (draws / 10), distanceTimesDraws: distance * (draws / 10),
      inDominantSuit: inDominant, dominantTimesShare: inDominant * shape.suitShare, liveTimesDraws: Math.min(live, MAX_FEATURE_COPIES) * (draws / 10),
      readyTimesDraws: (ready && waits.copies > 0 ? 1 : 0) * (draws / 10), waitTimesDraws: Math.min(waits.copies, 20) * (draws / 10),
      isolatedTimesDraws: shape.isolated * (draws / 10), highWorthTimesDraws: Math.max(...within.map((r) => r.worth)) * (draws / 10),
      riskTimesDraws: 100 * risk(tile) * (draws / 10),
    };
    return { tile, features: DISCARD_FEATURES.map((name) => features[name]) };
  });
}

/* Every legal discard with its value under the hand-plan evaluation, for tools that compare policies. */
export function rankHongKongDiscards(
  state: GameState,
  seat: Seat,
  legalTiles: readonly TileId[],
  style: HongKongStyle = DEFAULT_HONGKONG_STYLE,
): { tile: TileId; value: number }[] {
  if (state.ruleset !== "hongkong") return [];
  const player = state.players[seat]!;
  return rankDiscards(state, seat, player.concealed, player.melds, legalTiles, style);
}

export function bestHongKongDiscard(
  state: GameState,
  seat: Seat,
  legalTiles: readonly TileId[],
  style: HongKongStyle = DEFAULT_HONGKONG_STYLE,
  rng: () => number = Math.random,
): TileId | null {
  if (state.ruleset !== "hongkong") return null;
  if (style.learned && EXPERT_WEIGHTS.length === DISCARD_FEATURES.length) {
    // The model was fitted on the plan evaluation's leading candidates, so it only re-ranks those.
    const leading = hongKongDiscardFeatures(state, seat, legalTiles, style)
      .sort((a, b) => b.features[0]! - a.features[0]!)
      .slice(0, LEARNED_CANDIDATES);
    const scored = leading.map(({ tile, features }) => ({
      tile,
      value: features.reduce((sum, feature, i) => sum + (EXPERT_WEIGHTS[i]! * feature) / EXPERT_SCALES[i]!, 0),
    }));
    return chooseRanked(scored, style, rng)?.tile ?? null;
  }
  const player = state.players[seat]!;
  return chooseRanked(rankDiscards(state, seat, player.concealed, player.melds, legalTiles, style), style, rng)?.tile ?? null;
}

/* The claim worth making, or null to pass. The claimed hand is valued after its best discard
 * against the hand as held. */
export function hongKongClaim(
  state: GameState,
  seat: Seat,
  claims: Extract<Action, { type: "claim" }>[],
  style: HongKongStyle = DEFAULT_HONGKONG_STYLE,
  rng: () => number = Math.random,
): Extract<Action, { type: "claim" }> | null {
  if (state.ruleset !== "hongkong" || !state.lastDiscard) return null;
  const player = state.players[seat]!;
  const claimed = state.lastDiscard.tile;

  const heldCtx = makeContext(state, seat, player.concealed, player.melds, style);
  const held = handValue(heldCtx, player.concealed, null, readPlans(heldCtx, player.concealed), () => currentWaits(state, seat));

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
    const meld: MeldedSet = { kind: claim.meld[0] === claim.meld[1] ? "peng" : "chi", tiles: claim.meld, exposed: true };
    const legal = Array.from({ length: TILE_TYPE_COUNT }, (_, tile) => tile).filter((tile) => concealed[tile]! > 0);
    const top = best(rankDiscards(state, seat, concealed, [...player.melds, meld], legal, style));
    if (top && top.value > bestValue) {
      bestValue = top.value;
      choice = claim;
    }
  }
  return choice !== null && rng() < style.claimMissRate ? null : choice;
}
