import { decomposeMcrHand } from "./mcr-decomposition.js";
import { MCR_RULES_VERSION } from "./mcr-patterns.js";
import { prospectiveMcrScore, settleMcrScore, type McrSettlement } from "./mcr-game.js";
import { decomposeHand, isThirteenOrphans } from "./hand-structure.js";
import {
  TILE_TYPE_COUNT,
  TileId,
  WindName,
  buildFullWall,
  canStartChi,
  isFlower,
  isHonor,
  isSuited,
  totalTileCount,
} from "./tiles.js";
import { FLOWER_HAND, scoreHongKongHand, FanEntry, HongKongScore } from "./hongkong-scoring.js";
import {
  canCompleteWenzhouEightPairs,
  canCompleteWenzhouHand,
  eightPairsUsesPhysicalWildcard,
  isWenzhouAllTriplets,
  possibleWenzhouChis,
  possibleWenzhouChisFromWildcard,
  spendForIdentity,
  usesPhysicalWildcard,
  wenzhouDiscardKind,
  wenzhouUniformMelds,
} from "./wenzhou.js";


export type Seat = 0 | 1 | 2 | 3;

export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export const WIND_ORDER: readonly WindName[] = ["dong", "nan", "xi", "bei"];

export function seatWindOf(seat: Seat, dealer: Seat): WindName {
  return WIND_ORDER[(seat - dealer + 4) % 4]!;
}

export type MeldKind = "chi" | "peng" | "gang";

export interface MeldedSet {
  kind: MeldKind;
  tiles: TileId[];
  exposed: boolean;
  claimedFrom?: Seat;
  claimedTile?: TileId;
  hidden?: boolean;
}

export interface PlayerState {
  concealed: Uint8Array;
  melds: MeldedSet[];
  discards: TileId[];
  flowers: TileId[];
}

export type Phase = "maidi" | "flower" | "draw" | "discard" | "claim" | "won" | "draw-game";

export type Ruleset = "hongkong" | "wenzhou" | "mcr";

export interface WenzhouRules {
  simplified: boolean;
  niuPairRestriction: boolean;
  deadWall: boolean;
  noDiscardingWildcards: boolean;
  noWildcardClaims: boolean;
  allowWildcardGangUpgrade: boolean;
  discardPriority: boolean;
  threeWildcardAutowin: boolean;
  scoringTiers: boolean;
  caishenQian: boolean;
  maidiDingdi: boolean;
  sanBei: boolean;
}

export const SIMPLIFIED_WENZHOU_RULES: WenzhouRules = {
  simplified: true,
  niuPairRestriction: false,
  deadWall: false,
  noDiscardingWildcards: false,
  noWildcardClaims: false,
  allowWildcardGangUpgrade: false,
  discardPriority: false,
  threeWildcardAutowin: false,
  scoringTiers: false,
  caishenQian: false,
  maidiDingdi: false,
  sanBei: false,
};

export const CANONICAL_WENZHOU_RULES: WenzhouRules = {
  simplified: false,
  niuPairRestriction: true,
  deadWall: true,
  noDiscardingWildcards: true,
  noWildcardClaims: true,
  allowWildcardGangUpgrade: false,
  discardPriority: true,
  threeWildcardAutowin: true,
  scoringTiers: true,
  caishenQian: true,
  maidiDingdi: true,
  sanBei: true,
};

export const WENZHOU_DEAD_WALL_SIZE = 16;

export type ClaimType = "hu" | "peng" | "chi" | "gang";

export interface Claim {
  seat: Seat;
  type: ClaimType;
}

export interface GameState {
  mcrRulesVersion?: typeof MCR_RULES_VERSION;
  pendingFlower?: TileId | null;
  drawProvenance?: "normal" | "gang" | "flower" | null;
  wall: TileId[];
  wallIndex: number;
  replacementDraws: number;
  gangStreak: number;
  discards: number;
  wallExhausted: boolean;
  players: PlayerState[];
  dealer: Seat;
  prevalentWind: WindName;
  current: Seat;
  phase: Phase;
  allowSelfDrawWin: boolean;
  lastDiscard: { seat: Seat; tile: TileId } | null;
  lastDraw: TileId | null;
  openClaims: Claim[];
  provisionalClaim: Claim | null;
  provisionalMeld: TileId[] | null;
  pendingGang: { seat: Seat; tile: TileId; addedTile: TileId } | null;
  winner: Seat | null;
  winnerType: "hu" | "zimo" | null;
  winningTile: TileId | null;
  discarderSeat: Seat | null;
  robbingGang: boolean;
  winByGang: boolean;
  winByDoubleGang: boolean;
  heavenlyHand: boolean;
  earthlyHand: boolean;
  winByLastCatch: boolean;
  flowerHand: boolean;
  eightImmortals: boolean;
  roundNumber: number;
  dealerTermsThisRound: number;
  roundsCompleted: number;
  dealerStreak: number;
  scores: number[];
  minFan: number;
  noFlowersBonus: boolean;
  halfSpicy: boolean;
  consecutiveDealerBonus: boolean;
  fanCap: number;
  ruleset: Ruleset;
  jokerTile: TileId | null;
  wenzhouRules: WenzhouRules | null;
  maidiActive: boolean | null;
  dingdiPending: Seat[];
  dingdiSeats: Seat[];
  sanBeiPoints: number[];
}

export type Action =
  | { type: "replace-flower" }
  | { type: "discard-flower" }
  | { type: "draw" }
  | { type: "discard"; tile: TileId }
  | { type: "zimo" }
  | { type: "flower-win" }
  | { type: "gang"; tile: TileId; added: boolean }
  | { type: "claim"; meld: TileId[] }
  | { type: "pass" }
  | { type: "maidi" }
  | { type: "skip-maidi" }
  | { type: "dingdi" }
  | { type: "skip-dingdi" };

export function nextSeat(seat: Seat): Seat {
  return ((seat + 1) % 4) as Seat;
}

export function fullHandCounts(player: PlayerState): Uint8Array {
  const counts = Uint8Array.from(player.concealed);
  for (const meld of player.melds) {
    for (const tile of meld.tiles) counts[tile]!++;
  }
  return counts;
}

function hasConcealedWinShape(player: PlayerState, extraTile?: TileId): boolean {
  const counts = Uint8Array.from(player.concealed);
  if (extraTile !== undefined) counts[extraTile]!++;
  const meldsNeeded = 4 - player.melds.length;
  if (totalTileCount(counts) !== meldsNeeded * 3 + 2) return false;
  return decomposeHand({ concealed: counts, melds: player.melds }).length > 0
    || (player.melds.length === 0 && isThirteenOrphans(counts));
}

export function canWin(player: PlayerState, extraTile?: TileId): boolean {
  return hasConcealedWinShape(player, extraTile);
}

function winningFan(
  state: GameState,
  seat: Seat,
  selfDrawn: boolean,
  extraTile: TileId | undefined,
  robbingGang: boolean,
): number | "limit" | null {
  const player = state.players[seat]!;
  if (!hasConcealedWinShape(player, extraTile)) return null;
  const counts = Uint8Array.from(player.concealed);
  if (extraTile !== undefined) counts[extraTile]!++;
  return scoreForWinningCounts(state, seat, player, counts, selfDrawn, robbingGang)?.fan ?? null;
}

function scoreForWinningCounts(
  state: GameState,
  seat: Seat,
  player: PlayerState,
  counts: Uint8Array,
  selfDrawn: boolean,
  robbingGang: boolean,
): HongKongScore | null {
  return scoreHongKongHand(counts, {
    seatWind: seatWindOf(seat, state.dealer),
    prevalentWind: state.prevalentWind,
    selfDrawn,
    fullyConcealed: player.melds.every((m) => !m.exposed),
    gangCount: player.melds.filter((m) => m.kind === "gang").length,
    winByGang: selfDrawn && state.gangStreak >= 1,
    robbingGang,
    winByDoubleGang: selfDrawn && state.gangStreak >= 2,
    winByLastCatch: state.wallExhausted,
    heavenlyHand: selfDrawn && state.discards === 0 && state.gangStreak === 0,
    earthlyHand: !selfDrawn && !robbingGang && state.discards === 0 && noMeldsDeclared(state),
    flowers: player.flowers,
    noFlowersBonus: state.noFlowersBonus,
    consecutiveDealerBonus: state.consecutiveDealerBonus,
    dealerStreak: state.dealerStreak,
  }, player.melds);
}

export function currentHandFan(state: GameState, seat: Seat, selfDrawn: boolean): number | "limit" | null {
  if (state.ruleset !== "hongkong") return null;
  return winningFan(state, seat, selfDrawn, undefined, false);
}

export interface WaitInfo {
  tile: TileId;
  remaining: number;
  fan: number | "limit" | null;
  entries: FanEntry[];
  mcr?: { discardPoints: number; selfDrawPoints: number; discardEligible: boolean; selfDrawEligible: boolean };
}

const COPIES_PER_TILE = 4;

function waitsFor(state: GameState, seat: Seat, player: PlayerState, concealed: Uint8Array): WaitInfo[] {
  const waits: WaitInfo[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (isFlower(tile)) continue;
    const candidate = { ...player, concealed };
    if (state.ruleset === "wenzhou"
      ? state.jokerTile === null || !hasConcealedWenzhouWinShape(state, candidate, tile)
      : !canPlayerWin(state, candidate, tile, false)) continue;

    const counts = Uint8Array.from(concealed);
    counts[tile]!++;
    const score = state.ruleset === "hongkong" ? scoreForWinningCounts(state, seat, player, counts, false, false) : null;

    const mcrDiscard = state.ruleset === "mcr" ? prospectiveMcrScore({ ...state, wallExhausted: false, drawProvenance: null }, seat, candidate, false, tile) : null;
    const mcrDraw = state.ruleset === "mcr" ? prospectiveMcrScore({ ...state, wallExhausted: false, drawProvenance: null }, seat, { ...candidate, concealed: counts }, true, tile) : null;
    let seen = player.concealed[tile]! + (state.ruleset === "wenzhou" && tile === state.jokerTile ? 1 : 0);
    for (const [owner, p] of state.players.entries()) {
      for (const meld of p.melds) if (meld.exposed || owner === seat) for (const t of meld.tiles) if (t === tile) seen++;
      for (const d of p.discards) if (d === tile) seen++;
    }
    waits.push({
      tile,
      remaining: Math.max(0, COPIES_PER_TILE - seen),
      fan: score?.fan ?? null,
      entries: score?.entries ?? [],
      ...(mcrDiscard && mcrDraw ? { mcr: { discardPoints: mcrDiscard.qualifyingPoints, selfDrawPoints: mcrDraw.qualifyingPoints, discardEligible: mcrDiscard.canWin, selfDrawEligible: mcrDraw.canWin } } : {}),
    });
  }
  return waits;
}

export function waitsAfterDiscard(state: GameState, seat: Seat, discardTile: TileId): WaitInfo[] {
  const player = state.players[seat]!;
  if (player.concealed[discardTile]! < 1) return [];

  const afterDiscard = Uint8Array.from(player.concealed);
  afterDiscard[discardTile]!--;
  return waitsFor(state, seat, player, afterDiscard);
}

export function currentWaits(state: GameState, seat: Seat): WaitInfo[] {
  const player = state.players[seat]!;
  return waitsFor(state, seat, player, player.concealed);
}

export interface ReachableFan {
  discard: TileId | null;
  wait: WaitInfo;
}

function fanBeats(a: number | "limit", b: number | "limit"): boolean {
  if (a === "limit") return b !== "limit";
  if (b === "limit") return false;
  return a > b;
}

export function bestReachableFan(state: GameState, seat: Seat): ReachableFan | null {
  if (state.ruleset !== "hongkong") return null;
  const player = state.players[seat]!;
  let best: ReachableFan | null = null;
  const consider = (discard: TileId | null, waits: WaitInfo[]) => {
    for (const wait of waits) {
      if (wait.fan === null) continue;
      if (best === null || fanBeats(wait.fan, best.wait.fan!)) best = { discard, wait };
    }
  };
  consider(null, currentWaits(state, seat));
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! < 1) continue;
    consider(tile, waitsAfterDiscard(state, seat, tile));
  }
  return best;
}

function meetsMinFan(fan: number | "limit" | null, minFan: number): boolean {
  if (fan === null) return false;
  if (minFan <= 0) return true;
  if (fan === "limit") return true;
  return fan >= minFan;
}

function hasConcealedWenzhouWinShape(
  state: GameState,
  player: PlayerState,
  extraTile?: TileId,
  selfDrawn = true,
): boolean {
  const counts = Uint8Array.from(player.concealed);
  if (extraTile !== undefined) counts[extraTile]!++;
  const meldsNeeded = 5 - player.melds.length;
  if (totalTileCount(counts) !== meldsNeeded * 3 + 2) return false;
  const allowWildcardPair = selfDrawn || !(state.wenzhouRules?.niuPairRestriction ?? false);
  if (canCompleteWenzhouHand(counts, meldsNeeded, state.jokerTile!, allowWildcardPair)) return true;
  if (player.melds.length === 0 && (state.wenzhouRules?.scoringTiers ?? false)) {
    return canCompleteWenzhouEightPairs(counts, state.jokerTile!);
  }
  return false;
}

function wenzhouNoWildcardClaims(state: GameState): boolean {
  return state.ruleset === "wenzhou" && (state.wenzhouRules?.noWildcardClaims ?? false);
}

function legalDiscards(state: GameState, player: PlayerState): TileId[] {
  const held: TileId[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! > 0) held.push(tile);
  }
  if (state.ruleset !== "wenzhou" || !state.wenzhouRules) return held;
  const rules = state.wenzhouRules;
  let candidates = held;
  if (rules.noDiscardingWildcards && candidates.some((t) => t !== state.jokerTile)) {
    candidates = candidates.filter((t) => t !== state.jokerTile);
  }
  if (rules.discardPriority && candidates.some((t) => isHonor(t))) {
    candidates = candidates.filter((t) => isHonor(t));
  }
  return candidates;
}

function canPlayerWin(state: GameState, player: PlayerState, extraTile?: TileId, selfDrawn = true): boolean {
  if (state.ruleset === "wenzhou") return hasConcealedWenzhouWinShape(state, player, extraTile, selfDrawn);
  if (state.ruleset === "mcr") {
    const concealed = Uint8Array.from(player.concealed);
    if (extraTile !== undefined) concealed[extraTile]!++;
    return decomposeMcrHand({ concealed, melds: player.melds }).length > 0;
  }
  return canWin(player, extraTile);
}

function meetsWinRequirement(
  state: GameState,
  seat: Seat,
  player: PlayerState,
  selfDrawn: boolean,
  extraTile?: TileId,
  robbingGang = false,
): boolean {
  if (!canPlayerWin(state, player, extraTile, selfDrawn)) return false;
  if (state.ruleset === "wenzhou") return true;
  if (state.ruleset === "mcr") return prospectiveMcrScore(state, seat, player, selfDrawn, extraTile ?? state.lastDraw, robbingGang)?.canWin ?? false;
  return meetsMinFan(winningFan(state, seat, selfDrawn, extraTile, robbingGang), state.minFan);
}

export function possibleChis(player: PlayerState, tile: TileId): TileId[][] {
  if (!isSuited(tile)) return [];
  const c = player.concealed;
  const melds: TileId[][] = [];
  for (const start of [tile - 2, tile - 1, tile]) {
    if (start < 0 || !canStartChi(start)) continue;
    const a = start;
    const b = start + 1;
    const c2 = start + 2;
    if (tile !== a && tile !== b && tile !== c2) continue;
    const has = (t: TileId) => (c[t]! >= (t === tile ? 0 : 1));
    if (has(a) && has(b) && has(c2)) melds.push([a, b, c2]);
  }
  return melds;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(wall: TileId[], seed?: number): void {
  const rng = seed === undefined ? Math.random : mulberry32(seed);
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [wall[i], wall[j]] = [wall[j]!, wall[i]!];
  }
}

function clonePlayers(players: PlayerState[]): PlayerState[] {
  return players.map((p) => ({
    concealed: Uint8Array.from(p.concealed),
    melds: p.melds.map((m) => ({ ...m, tiles: [...m.tiles] })),
    discards: [...p.discards],
    flowers: [...p.flowers],
  }));
}

function emptyPlayers(): PlayerState[] {
  return SEATS.map(() => ({
    concealed: new Uint8Array(TILE_TYPE_COUNT),
    melds: [],
    discards: [],
    flowers: [],
  }));
}

export interface GameConfig {
  seed?: number;
  wall?: TileId[];
  dealer?: Seat;
  prevalentWind?: WindName;
  roundNumber?: number;
  dealerTermsThisRound?: number;
  roundsCompleted?: number;
  dealerStreak?: number;
  scores?: number[];
  minFan?: number;
  useFlowers?: boolean;
  noFlowersBonus?: boolean;
  halfSpicy?: boolean;
  consecutiveDealerBonus?: boolean;
  fanCap?: number;
  ruleset?: Ruleset;
  wenzhouRules?: WenzhouRules;
}

function dealSize(ruleset: Ruleset): number {
  return ruleset === "wenzhou" ? 16 : 13;
}

export function createGame(config: GameConfig = {}): GameState {
  const ruleset = config.ruleset ?? "hongkong";
  if (!["hongkong", "wenzhou", "mcr"].includes(ruleset)) throw new Error("Unsupported ruleset");
  const useFlowers = ruleset === "hongkong" ? config.useFlowers ?? true : ruleset === "mcr";
  const wall = config.wall ? [...config.wall] : buildFullWall(useFlowers);
  if (!config.wall) shuffle(wall, config.seed);
  const jokerTile = ruleset === "wenzhou" ? wall[wall.length - 1]! : null;
  const players = emptyPlayers();
  let idx = 0;
  let initialReplacements = 0;
  const toDeal = dealSize(ruleset);
  for (const seat of SEATS) {
    let dealt = 0;
    while (dealt < toDeal) {
      let tile = wall[idx++]!;
      while (isFlower(tile)) {
        players[seat]!.flowers.push(tile);
        tile = wall[wall.length - 1 - initialReplacements++]!;
      }
      players[seat]!.concealed[tile]!++;
      dealt++;
    }
  }
  const dealer = config.dealer ?? 0;
  const wenzhouRules = ruleset === "wenzhou" ? { ...SIMPLIFIED_WENZHOU_RULES, ...config.wenzhouRules } : null;
  return {
    ...(ruleset === "mcr" ? { mcrRulesVersion: MCR_RULES_VERSION } : {}),
    pendingFlower: null,
    drawProvenance: null,
    wall,
    wallIndex: idx,
    replacementDraws: initialReplacements,
    gangStreak: 0,
    discards: 0,
    wallExhausted: false,
    players,
    dealer,
    prevalentWind: config.prevalentWind ?? "dong",
    current: dealer,
    phase: wenzhouRules?.maidiDingdi ? "maidi" : "draw",
    allowSelfDrawWin: false,
    lastDiscard: null,
    lastDraw: null,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
    winner: null,
    winnerType: null,
    winningTile: null,
    discarderSeat: null,
    robbingGang: false,
    winByGang: false,
    winByDoubleGang: false,
    heavenlyHand: false,
    earthlyHand: false,
    winByLastCatch: false,
    flowerHand: false,
    eightImmortals: false,
    roundNumber: config.roundNumber ?? 1,
    dealerTermsThisRound: config.dealerTermsThisRound ?? 1,
    roundsCompleted: config.roundsCompleted ?? 0,
    dealerStreak: config.dealerStreak ?? 1,
    scores: config.scores ?? [0, 0, 0, 0],
    minFan: ruleset === "mcr" ? 8 : config.minFan ?? 0,
    noFlowersBonus: config.noFlowersBonus ?? false,
    halfSpicy: config.halfSpicy ?? false,
    consecutiveDealerBonus: config.consecutiveDealerBonus ?? false,
    fanCap: config.fanCap ?? 10,
    ruleset,
    jokerTile,
    wenzhouRules,
    maidiActive: null,
    dingdiPending: [],
    dingdiSeats: [],
    sanBeiPoints: [0, 0, 0, 0],
  };
}

function reservedTailTiles(state: GameState): number {
  if (state.ruleset !== "wenzhou") return 0;
  return state.wenzhouRules?.deadWall ? WENZHOU_DEAD_WALL_SIZE : 1;
}

export function tilesRemaining(state: GameState): number {
  return state.wall.length - reservedTailTiles(state) - state.wallIndex - state.replacementDraws;
}

export function getLegalActions(state: GameState, seat: Seat): Action[] {
  switch (state.phase) {
    case "flower":
      return seat === state.current ? [...(tilesRemaining(state) > 0 ? [{ type: "replace-flower" } as const] : []), { type: "discard-flower" }] : [];
    case "maidi":
      if (state.maidiActive === null) {
        return seat === state.dealer ? [{ type: "maidi" }, { type: "skip-maidi" }] : [];
      }
      return state.dingdiPending.includes(seat) ? [{ type: "dingdi" }, { type: "skip-dingdi" }] : [];
    case "draw":
      return seat === state.current ? [{ type: "draw" }] : [];
    case "discard": {
      if (seat !== state.current) return [];
      const player = state.players[state.current]!;
      const actions: Action[] = [];
      for (const tile of legalDiscards(state, player)) {
        actions.push({ type: "discard", tile });
      }
      if (state.allowSelfDrawWin && meetsWinRequirement(state, state.current, player, true)) {
        actions.push({ type: "zimo" });
      }
      const allowGang = state.allowSelfDrawWin && tilesRemaining(state) > 0;
      for (let tile = 0; allowGang && tile < TILE_TYPE_COUNT; tile++) {
        if (state.ruleset === "wenzhou") {
          if (
            player.concealed[tile]! >= 1 &&
            spendForIdentity(player.concealed, tile, 4, state.jokerTile!) !== null
          ) {
            actions.push({ type: "gang", tile, added: false });
          }
        } else if (player.concealed[tile]! >= 4) {
          actions.push({ type: "gang", tile, added: false });
        }
      }
      for (const meld of player.melds) {
        if (!allowGang || meld.kind !== "peng") continue;
        const anchor = meld.tiles[0]!;
        const eligible =
          state.ruleset === "wenzhou"
            ? spendForIdentity(player.concealed, anchor, 1, state.jokerTile!, wenzhouNoWildcardClaims(state) || !state.wenzhouRules?.allowWildcardGangUpgrade) !== null
            : player.concealed[anchor]! >= 1;
        if (eligible) actions.push({ type: "gang", tile: anchor, added: true });
      }
      if (state.ruleset === "hongkong" && player.flowers.length === 7 && meetsMinFan(FLOWER_HAND.fan, state.minFan)) {
        actions.push({ type: "flower-win" });
      }
      return actions;
    }
    case "claim": {
      const own = currentlyOfferedClaims(state.openClaims).find((c) => c.seat === seat);
      if (!own || !state.lastDiscard) return [];
      const actions: Action[] = [];
      const tile = state.lastDiscard.tile;
      const claimant = state.players[own.seat]!;
      const kind = state.ruleset === "wenzhou" ? wenzhouDiscardKind(tile, state.jokerTile!) : "real";
      const restrictToReal = wenzhouNoWildcardClaims(state);
      if (own.type === "hu") {
        actions.push({ type: "claim", meld: [tile] });
      } else if (own.type === "chi") {
        const chis =
          kind === "joker"
            ? possibleWenzhouChisFromWildcard(claimant.concealed, tile, state.jokerTile!, false, restrictToReal)
            : kind === "caishen"
              ? possibleWenzhouChisFromWildcard(claimant.concealed, tile, state.jokerTile!, true, restrictToReal)
              : state.ruleset === "wenzhou"
                ? possibleWenzhouChis(claimant.concealed, tile, state.jokerTile!, restrictToReal)
                : possibleChis(claimant, tile);
        for (const meld of chis) actions.push({ type: "claim", meld });
      } else if (state.ruleset === "wenzhou") {
        for (const meld of wenzhouClaimMelds(state, claimant.concealed, tile)) actions.push({ type: "claim", meld });
      } else if (own.type === "gang") {
        actions.push({ type: "claim", meld: [tile, tile, tile, tile] });
        actions.push({ type: "claim", meld: [tile, tile, tile] });
      } else {
        actions.push({ type: "claim", meld: [tile, tile, tile] });
      }
      actions.push({ type: "pass" });
      return actions;
    }
    case "won":
    case "draw-game":
      return [];
  }
}

export function applyAction(state: GameState, seat: Seat, action: Action): GameState {
  switch (action.type) {
    case "replace-flower":
      return replaceMcrFlower(state);
    case "discard-flower":
      return discardMcrFlower(state);
    case "draw":
      return draw(state);
    case "discard":
      return discard(state, action.tile);
    case "zimo":
      return finishWin(state, state.current, "zimo", state.lastDraw, {
        winByGang: state.gangStreak >= 1,
        winByDoubleGang: state.gangStreak >= 2,
      });
    case "flower-win":
      return finishWin(state, state.current, "zimo", null, { flowerHand: true });
    case "gang":
      return action.added ? applyAddedGang(state, action.tile) : applyConcealedGang(state, action.tile);
    case "claim":
      return applyClaim(state, seat, action.meld);
    case "pass":
      return pass(state, seat);
    case "maidi":
      return { ...state, maidiActive: true, dingdiPending: SEATS.filter((s) => s !== state.dealer) };
    case "skip-maidi":
      return { ...state, maidiActive: false, phase: "draw" };
    case "dingdi":
      return resolveDingdi(state, seat, true);
    case "skip-dingdi":
      return resolveDingdi(state, seat, false);
  }
}

function resolveDingdi(state: GameState, seat: Seat, countered: boolean): GameState {
  const dingdiPending = state.dingdiPending.filter((s) => s !== seat);
  const dingdiSeats = countered ? [...state.dingdiSeats, seat] : state.dingdiSeats;
  return { ...state, dingdiPending, dingdiSeats, phase: dingdiPending.length === 0 ? "draw" : "maidi" };
}

function revealFlower(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  players[state.current]!.flowers.push(tile);
  if (state.ruleset === "hongkong" && players[state.current]!.flowers.length >= 8) {
    return finishWin({ ...state, players }, state.current, "zimo", null, {
      eightImmortals: true,
    });
  }
  return { ...state, players };
}

function wallDepleted(state: GameState): boolean {
  return state.wallIndex + state.replacementDraws >= state.wall.length - reservedTailTiles(state);
}

function takeReplacement(state: GameState): { state: GameState; tile: TileId } | null {
  if (wallDepleted(state)) return null;
  const tile = state.wall[state.wall.length - 1 - reservedTailTiles(state) - state.replacementDraws]!;
  return { state: { ...state, replacementDraws: state.replacementDraws + 1 }, tile };
}

function hasThreeWildcards(state: GameState, seat: Seat): boolean {
  if (state.ruleset !== "wenzhou" || !state.wenzhouRules?.threeWildcardAutowin) return false;
  return state.players[seat]!.concealed[state.jokerTile!]! >= 3;
}

function draw(state: GameState): GameState {
  let s: GameState = { ...state, players: clonePlayers(state.players) };
  if (wallDepleted(s)) {
    return { ...s, phase: "draw-game" };
  }
  let tile = s.wall[s.wallIndex]!;
  s = { ...s, wallIndex: s.wallIndex + 1 };
  while (isFlower(tile)) {
    if (s.ruleset === "mcr") return { ...s, phase: "flower", pendingFlower: tile, lastDraw: tile, drawProvenance: "flower", wallExhausted: wallDepleted(s), allowSelfDrawWin: false };
    s = revealFlower(s, tile);
    if (s.phase === "won") return s;
    const r = takeReplacement(s);
    if (r === null) return { ...s, phase: "draw-game" };
    s = r.state;
    tile = r.tile;
  }
  s.players[s.current]!.concealed[tile]!++;
  if (hasThreeWildcards(s, s.current)) {
    return finishWin(s, s.current, "zimo", tile);
  }
  return {
    ...s,
    lastDraw: tile,
    wallExhausted: wallDepleted(s),
    gangStreak: 0,
    drawProvenance: "normal",
    phase: "discard",
    allowSelfDrawWin: true,
  };
}

function drawReplacement(state: GameState, players: PlayerState[]): GameState {
  let s: GameState = { ...state, players };
  const r = takeReplacement(s);
  if (r === null) return { ...s, phase: "draw-game" };
  s = r.state;
  let tile = r.tile;
  while (isFlower(tile)) {
    if (s.ruleset === "mcr") return { ...s, phase: "flower", pendingFlower: tile, lastDraw: tile, drawProvenance: "flower", wallExhausted: wallDepleted(s), allowSelfDrawWin: false };
    s = revealFlower(s, tile);
    if (s.phase === "won") return s;
    const r2 = takeReplacement(s);
    if (r2 === null) return { ...s, phase: "draw-game" };
    s = r2.state;
    tile = r2.tile;
  }
  s.players[s.current]!.concealed[tile]!++;
  if (hasThreeWildcards(s, s.current)) {
    return finishWin(s, s.current, "zimo", tile, { winByGang: s.gangStreak + 1 >= 1, winByDoubleGang: s.gangStreak + 1 >= 2 });
  }
  return {
    ...s,
    lastDraw: tile,
    wallExhausted: wallDepleted(s),
    gangStreak: s.gangStreak + 1,
    drawProvenance: "gang",
    phase: "discard",
    allowSelfDrawWin: true,
  };
}

function replaceMcrFlower(state: GameState): GameState {
  if (state.ruleset !== "mcr" || state.phase !== "flower" || state.pendingFlower == null) return state;
  const players = clonePlayers(state.players);
  players[state.current]!.flowers.push(state.pendingFlower);
  const replacement = takeReplacement({ ...state, players, pendingFlower: null });
  if (!replacement) return { ...state, players, pendingFlower: null, phase: "draw-game" };
  const { tile } = replacement;
  const next = { ...replacement.state, lastDraw: tile, drawProvenance: "flower" as const, wallExhausted: wallDepleted(replacement.state), gangStreak: 0 };
  if (isFlower(tile)) return { ...next, pendingFlower: tile, phase: "flower" };
  players[state.current]!.concealed[tile]!++;
  return { ...next, phase: "discard", allowSelfDrawWin: true };
}

function discardMcrFlower(state: GameState): GameState {
  if (state.ruleset !== "mcr" || state.phase !== "flower" || state.pendingFlower == null) return state;
  const players = clonePlayers(state.players);
  players[state.current]!.discards.push(state.pendingFlower);
  return { ...state, players, pendingFlower: null, lastDiscard: { seat: state.current, tile: state.pendingFlower },
    current: nextSeat(state.current), phase: "draw", discards: state.discards + 1, gangStreak: 0,
    drawProvenance: null, allowSelfDrawWin: false, openClaims: [] };
}

function applyConcealedGang(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const p = players[state.current]!;
  const tiles =
    state.ruleset === "wenzhou"
      ? spendForIdentity(p.concealed, tile, 4, state.jokerTile!)!
      : [tile, tile, tile, tile];
  for (const t of tiles) p.concealed[t]! -= 1;
  p.melds.push({ kind: "gang", tiles, exposed: false });
  return drawReplacement(state, players);
}

/* Promote the exposed peng of `tile` with the physical `addedTile`, keeping its original tiles,
 * then draw the replacement. */
function completeAddedGang(state: GameState, players: PlayerState[], seat: Seat, tile: TileId, addedTile: TileId): GameState {
  const peng = players[seat]!.melds.find((m) => m.kind === "peng" && m.tiles[0] === tile);
  if (!peng) throw new Error(`no exposed peng of tile ${tile} to upgrade`);
  peng.kind = "gang";
  peng.tiles = [...peng.tiles, addedTile];
  const promoted = seat === state.dealer ? addSanBeiPoints(state, peng.claimedFrom, 1) : state;
  return drawReplacement(promoted, players);
}

function claimTier(type: ClaimType): 0 | 1 | 2 {
  return type === "hu" ? 0 : type === "chi" ? 2 : 1;
}

export function currentlyOfferedClaims(openClaims: readonly Claim[]): Claim[] {
  const seenTiers = new Set<number>();
  const offered: Claim[] = [];
  for (const c of openClaims) {
    const tier = claimTier(c.type);
    if (seenTiers.has(tier)) continue;
    seenTiers.add(tier);
    offered.push(c);
  }
  return offered;
}

function computeRobbers(state: GameState, tile: TileId): Claim[] {
  const claims: Claim[] = [];
  for (let step = 1; step <= 3; step++) {
    const seat = ((state.current + step) % 4) as Seat;
    if (meetsWinRequirement(state, seat, state.players[seat]!, false, tile, true)) {
      claims.push({ seat, type: "hu" });
    }
  }
  return claims;
}

function applyAddedGang(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const player = players[state.current]!;
  const addedTile =
    state.ruleset === "wenzhou"
      ? spendForIdentity(player.concealed, tile, 1, state.jokerTile!, wenzhouNoWildcardClaims(state) || !state.wenzhouRules?.allowWildcardGangUpgrade)![0]!
      : tile;
  player.concealed[addedTile]!--;
  const robbers = computeRobbers(state, tile);
  if (robbers.length > 0) {
    return {
      ...state,
      players,
      lastDiscard: { seat: state.current, tile },
      openClaims: robbers,
      provisionalClaim: null,
      provisionalMeld: null,
      pendingGang: { seat: state.current, tile, addedTile },
      phase: "claim",
      allowSelfDrawWin: false,
    };
  }
  return completeAddedGang(state, players, state.current, tile, addedTile);
}

function computeOpenClaims(
  state: GameState,
  discarder: Seat,
  tile: TileId,
  players: PlayerState[],
): Claim[] {
  const claims: Claim[] = [];
  const hasEntry = (seat: Seat) => claims.some((c) => c.seat === seat);
  for (let step = 1; step <= 3; step++) {
    const seat = ((discarder + step) % 4) as Seat;
    if (meetsWinRequirement(state, seat, players[seat]!, false, tile)) {
      claims.push({ seat, type: "hu" });
    }
  }
  for (let step = 1; step <= 3; step++) {
    const seat = ((discarder + step) % 4) as Seat;
    if (hasEntry(seat)) continue;
    const concealed = players[seat]!.concealed;
    if (state.ruleset === "wenzhou") {
      const melds = wenzhouClaimMelds(state, concealed, tile);
      if (melds.length > 0) {
        claims.push({ seat, type: melds.some((m) => m.length === 4) ? "gang" : "peng" });
      }
    } else if (concealed[tile]! >= 3 && tilesRemaining(state) > 0) {
      claims.push({ seat, type: "gang" });
    } else if (concealed[tile]! >= 2) {
      claims.push({ seat, type: "peng" });
    }
  }
  const next = nextSeat(discarder);
  const nextConcealed = players[next]!.concealed;
  const kind = state.ruleset === "wenzhou" ? wenzhouDiscardKind(tile, state.jokerTile!) : "real";
  const restrictToReal = wenzhouNoWildcardClaims(state);
  const chiCount =
    kind === "joker"
      ? possibleWenzhouChisFromWildcard(nextConcealed, tile, state.jokerTile!, false, restrictToReal).length
      : kind === "caishen"
        ? possibleWenzhouChisFromWildcard(nextConcealed, tile, state.jokerTile!, true, restrictToReal).length
        : state.ruleset === "wenzhou"
          ? possibleWenzhouChis(nextConcealed, tile, state.jokerTile!, restrictToReal).length
          : possibleChis(players[next]!, tile).length;
  if (!hasEntry(next) && chiCount > 0) {
    claims.push({ seat: next, type: "chi" });
  }
  return claims;
}

function wenzhouClaimMelds(state: GameState, concealed: Uint8Array, tile: TileId): TileId[][] {
  const kind = wenzhouDiscardKind(tile, state.jokerTile!);
  const melds = wenzhouUniformMelds(concealed, tile, state.jokerTile!, kind, wenzhouNoWildcardClaims(state));
  return tilesRemaining(state) > 0 ? melds : melds.filter((meld) => meld.length === 3);
}

function addSanBeiPoints(state: GameState, feeder: Seat | undefined, points: number): GameState {
  if (feeder === undefined || feeder === state.dealer) return state;
  const sanBeiPoints = [...state.sanBeiPoints];
  sanBeiPoints[feeder]! += points;
  return { ...state, sanBeiPoints };
}

function discard(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const seat = state.current;
  players[seat]!.concealed[tile]!--;
  players[seat]!.discards.push(tile);
  const openClaims = computeOpenClaims(state, seat, tile, players);
  const base = {
    ...state,
    players,
    lastDiscard: { seat, tile },
    discards: state.discards + 1,
    gangStreak: 0,
    allowSelfDrawWin: false,
  };
  if (openClaims.length > 0) {
    return { ...base, openClaims, provisionalClaim: null, provisionalMeld: null, phase: "claim" };
  }
  return { ...base, openClaims: [], provisionalClaim: null, provisionalMeld: null, current: nextSeat(seat), phase: "draw" };
}

function finalizeClaim(state: GameState, claim: Claim, meld: TileId[]): GameState {
  const discarded = state.lastDiscard;
  if (!discarded) return state;

  if (claim.type === "hu") {
    return finishWin(state, claim.seat, "hu", discarded.tile, {
      robbingGang: state.pendingGang !== null,
    });
  }

  const isGang = meld.length === 4;
  const withSanBei = claim.seat === state.dealer ? addSanBeiPoints(state, discarded.seat, isGang ? 2 : 1) : state;
  const players = clonePlayers(withSanBei.players);
  const claimant = players[claim.seat]!;

  const toRemove = new Uint8Array(TILE_TYPE_COUNT);
  for (const tile of meld) toRemove[tile]!++;
  toRemove[discarded.tile]!--;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    claimant.concealed[tile]! -= toRemove[tile]!;
  }

  claimant.melds.push({
    kind: claim.type === "chi" ? "chi" : isGang ? "gang" : "peng",
    tiles: [...meld],
    exposed: true,
    claimedFrom: discarded.seat,
    claimedTile: discarded.tile,
  });
  players[discarded.seat]!.discards.pop();

  const base: GameState = {
    ...withSanBei,
    players,
    current: claim.seat,
    lastDiscard: null,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
  };

  if (isGang) {
    return drawReplacement(base, players);
  }
  return { ...base, gangStreak: 0, phase: "discard", allowSelfDrawWin: false };
}

function applyClaim(state: GameState, seat: Seat, meld: TileId[]): GameState {
  const own = currentlyOfferedClaims(state.openClaims).find((c) => c.seat === seat);
  if (!own) return state;
  const prior = state.provisionalClaim;
  const best = prior && claimTier(prior.type) <= claimTier(own.type)
    ? { claim: prior, meld: state.provisionalMeld! }
    : { claim: own, meld };
  return settleClaims(state, state.openClaims.filter((c) => c.seat !== seat), best.claim, best.meld);
}

/* Apply the best submitted claim once no undecided seat outranks it; otherwise hold it
 * provisionally and drop undecided claims it already beats. */
function settleClaims(state: GameState, openClaims: Claim[], claim: Claim, meld: TileId[]): GameState {
  const higher = openClaims.filter((c) => claimTier(c.type) < claimTier(claim.type));
  if (higher.length === 0) return finalizeClaim({ ...state, openClaims: [] }, claim, meld);
  return { ...state, openClaims: higher, provisionalClaim: claim, provisionalMeld: meld };
}

function pass(state: GameState, seat: Seat): GameState {
  const openClaims = state.openClaims.filter((c) => c.seat !== seat);

  if (state.provisionalClaim) {
    return settleClaims(state, openClaims, state.provisionalClaim, state.provisionalMeld!);
  }

  if (openClaims.length > 0) {
    return { ...state, openClaims };
  }

  if (state.pendingGang) {
    const { seat: gangSeat, tile, addedTile } = state.pendingGang;
    return completeAddedGang(
      { ...state, lastDiscard: null, openClaims: [], provisionalClaim: null, provisionalMeld: null, pendingGang: null },
      clonePlayers(state.players), gangSeat, tile, addedTile,
    );
  }

  const discarded = state.lastDiscard;
  if (!discarded) return state;
  return {
    ...state,
    current: nextSeat(discarded.seat),
    gangStreak: 0,
    phase: "draw",
    allowSelfDrawWin: false,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
  };
}

function noMeldsDeclared(state: GameState): boolean {
  return state.players.every((p) => p.melds.length === 0);
}

function finishWin(
  state: GameState,
  seat: Seat,
  type: "hu" | "zimo",
  tile: TileId | null,
  flags: {
    robbingGang?: boolean;
    winByGang?: boolean;
    winByDoubleGang?: boolean;
    flowerHand?: boolean;
    eightImmortals?: boolean;
  } = {},
): GameState {
  return {
    ...state,
    winner: seat,
    winnerType: type,
    winningTile: tile,
    discarderSeat: type === "hu" ? state.lastDiscard?.seat ?? null : null,
    robbingGang: flags.robbingGang ?? false,
    winByGang: flags.winByGang ?? false,
    winByDoubleGang: flags.winByDoubleGang ?? false,
    flowerHand: flags.flowerHand ?? false,
    eightImmortals: flags.eightImmortals ?? false,
    heavenlyHand: type === "zimo" && state.discards === 0 && state.gangStreak === 0,
    earthlyHand:
      seat !== state.dealer &&
      noMeldsDeclared(state) &&
      (type === "hu"
        ? !(flags.robbingGang ?? false) && state.discards === 1
        : state.ruleset === "wenzhou" && state.players[seat]!.discards.length === 0),
    winByLastCatch: state.wallExhausted,
    phase: "won",
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
  };
}

export function scoreWinner(state: GameState): HongKongScore | null {
  if (state.phase !== "won" || state.winner === null) {
    return null;
  }
  if (state.ruleset !== "hongkong") return null;
  if (state.eightImmortals) {
    return { fan: "limit", entries: [{ name: "Eight Immortals", fan: "limit" }] };
  }
  if (state.flowerHand) {
    return { fan: FLOWER_HAND.fan, entries: [FLOWER_HAND] };
  }
  if (state.winnerType === null) return null;
  const player = state.players[state.winner]!;
  const counts = Uint8Array.from(player.concealed);
  if (state.winnerType === "hu" && state.winningTile !== null) {
    counts[state.winningTile]!++;
  }
  return scoreHongKongHand(counts, {
    seatWind: seatWindOf(state.winner, state.dealer),
    prevalentWind: state.prevalentWind,
    selfDrawn: state.winnerType === "zimo",
    fullyConcealed: player.melds.every((m) => !m.exposed),
    gangCount: player.melds.filter((m) => m.kind === "gang").length,
    winByGang: state.winByGang,
    robbingGang: state.robbingGang,
    winByDoubleGang: state.winByDoubleGang,
    winByLastCatch: state.winByLastCatch,
    heavenlyHand: state.heavenlyHand,
    earthlyHand: state.earthlyHand,
    flowers: player.flowers,
    noFlowersBonus: state.noFlowersBonus,
    consecutiveDealerBonus: state.consecutiveDealerBonus,
    dealerStreak: state.dealerStreak,
  }, player.melds);
}

export interface SettlementConfig {
  capFan?: number;
  capPoints?: number;
  halfSpicy?: boolean;
}

export interface SettlementPayment {
  seat: Seat;
  points: number;
  dealerDoubled: boolean;
}

export interface Settlement {
  ruleset?: "hongkong";
  winner: Seat;
  winnerType: "hu" | "zimo";
  fan: HongKongScore["fan"];
  points: number;
  deltas: number[];
  base: number;
  payments: SettlementPayment[];
}

export function fanToPoints(fan: HongKongScore["fan"], config: SettlementConfig = {}): number {
  const capFan = config.capFan ?? 10;
  const capPoints = config.capPoints ?? 2 ** capFan;
  if (fan === "limit") return capPoints;
  if (!config.halfSpicy) {
    if (fan >= capFan) return capPoints;
    return Math.min(2 ** fan, capPoints);
  }
  if (fan <= 4) return Math.min(2 ** fan, capPoints);
  const stepsPastFour = fan - 4;
  const doubleSteps = Math.floor(stepsPastFour / 2);
  const points = 16 * 2 ** doubleSteps * (fan % 2 === 0 ? 1 : 1.5);
  return Math.min(points, capPoints);
}

export function settleScore(state: GameState, config: SettlementConfig = {}): Settlement | McrSettlement | null {
  if (state.ruleset === "mcr") return settleMcrScore(state);
  if (state.phase !== "won" || state.winner === null || state.winnerType === null) {
    return null;
  }
  const score = scoreWinner(state);
  if (!score) return null;
  const winner = state.winner;
  const base = fanToPoints(score.fan, {
    halfSpicy: state.halfSpicy,
    capFan: state.fanCap,
    capPoints: 2 ** state.fanCap,
    ...config,
  });
  const deltas = [0, 0, 0, 0];
  const payments: SettlementPayment[] = [];

  if (state.winnerType === "zimo") {
    const winnerIsDealer = winner === state.dealer;
    for (const seat of SEATS) {
      if (seat === winner) continue;
      const dealerDoubled = winnerIsDealer || seat === state.dealer;
      const pay = dealerDoubled ? 2 * base : base;
      deltas[winner]! += pay;
      deltas[seat]! -= pay;
      payments.push({ seat, points: pay, dealerDoubled });
    }
  } else {
    const payer = state.discarderSeat;
    if (payer === null) return null;
    const dealerDoubled = winner === state.dealer || payer === state.dealer;
    const pay = dealerDoubled ? 2 * base : base;
    deltas[winner]! += pay;
    deltas[payer]! -= pay;
    payments.push({ seat: payer, points: pay, dealerDoubled });
  }

  return { winner, winnerType: state.winnerType, fan: score.fan, points: deltas[winner]!, deltas, base, payments };
}

function wenzhouBaseStake(dealerStreak: number): number {
  return Math.min(2 + 2 * (dealerStreak - 1), 8);
}

const WENZHOU_MAIDI_STEP = 2;

function wenzhouEffectiveBaseStake(state: GameState): number {
  const base = wenzhouBaseStake(state.dealerStreak);
  return state.maidiActive ? base + WENZHOU_MAIDI_STEP : base;
}

function wenzhouDingdiDeltas(state: GameState): number[] {
  const deltas = [0, 0, 0, 0];
  if (state.dingdiSeats.length === 0) return deltas;
  if (state.phase !== "won" || state.winner === null || state.winner === state.dealer) return deltas;
  for (const seat of state.dingdiSeats) {
    deltas[seat]! += WENZHOU_MAIDI_STEP;
    deltas[state.dealer]! -= WENZHOU_MAIDI_STEP;
  }
  return deltas;
}

function wenzhouHandMultiplier(state: GameState): 1 | 2 | 4 {
  if (state.heavenlyHand || state.earthlyHand) return 4;

  const winner = state.players[state.winner!]!;
  const meldsNeeded = 5 - winner.melds.length;
  const counts = Uint8Array.from(winner.concealed);
  if (state.winnerType === "hu" && state.winningTile !== null) counts[state.winningTile]!++;

  const standardWin = canCompleteWenzhouHand(counts, meldsNeeded, state.jokerTile!);
  const isEightPairs =
    !standardWin && winner.melds.length === 0 && canCompleteWenzhouEightPairs(counts, state.jokerTile!);
  if (isEightPairs && !eightPairsUsesPhysicalWildcard(counts, state.jokerTile!)) return 4;

  if (
    state.winnerType === "hu" &&
    winner.melds.length === 5 &&
    winner.melds.every((m) => m.exposed) &&
    totalTileCount(winner.concealed) === 1 &&
    winner.concealed[state.jokerTile!] !== 1
  ) {
    return 4;
  }

  if (
    !isEightPairs &&
    isWenzhouAllTriplets(meldsNeeded, winner.melds, winner.concealed, state.winningTile, state.jokerTile!)
  ) {
    return 4;
  }

  if (isEightPairs) {
    return state.winnerType === "zimo" ? 2 : 1;
  }

  if (state.winnerType === "zimo" || state.robbingGang) return 2;
  const meldJoker = winner.melds.some((m) => m.tiles.includes(state.jokerTile!));
  if (!meldJoker && !usesPhysicalWildcard(counts, meldsNeeded, state.jokerTile!)) return 2;
  return 1;
}

function wenzhouHandDeltas(state: GameState, multiplier: number, baseStake: number): number[] {
  const amount = baseStake * multiplier;
  const deltas = [0, 0, 0, 0];
  const winner = state.winner!;

  if (winner === state.dealer && (state.wenzhouRules?.sanBei ?? false)) {
    const liable = SEATS.filter((s) => s !== state.dealer && state.sanBeiPoints[s]! >= 3);
    if (liable.length > 0) {
      const total = state.winnerType === "zimo" ? amount * 3 : amount;
      deltas[winner]! += total;
      for (const seat of liable) deltas[seat]! -= total / liable.length;
      return deltas;
    }
  }

  if (state.winnerType === "zimo") {
    for (const seat of SEATS) {
      if (seat === winner) deltas[seat]! += amount * 3;
      else deltas[seat]! -= amount;
    }
  } else {
    const payer = state.discarderSeat;
    if (payer !== null) {
      deltas[winner]! += amount;
      deltas[payer]! -= amount;
    }
  }
  return deltas;
}

function wenzhouCaishenDeltas(state: GameState, multiplier: number, baseStake: number): number[] {
  const jokerTile = state.jokerTile!;
  const heldCounts = SEATS.map((seat) => {
    let n = state.players[seat]!.concealed[jokerTile]!;
    for (const meld of state.players[seat]!.melds) {
      n += meld.tiles.filter((t) => t === jokerTile).length;
    }
    if (state.winner === seat && state.winnerType === "hu" && state.winningTile === jokerTile) n += 1;
    return n;
  });

  const perUnit = baseStake * (multiplier === 4 ? 2 : 1);
  const deltas = [0, 0, 0, 0];
  for (const holder of SEATS) {
    const held = heldCounts[holder]!;
    if (held === 0) continue;
    const payout = held * perUnit;
    for (const payer of SEATS) {
      if (payer === holder) continue;
      deltas[holder]! += payout;
      deltas[payer]! -= payout;
    }
  }
  return deltas;
}

export function nextHandConfig(state: GameState, seed?: number): GameConfig {
  let dealer = state.ruleset === "mcr" ? nextSeat(state.dealer) : state.dealer;
  if (state.phase === "won" && state.winner !== null && state.winner !== state.dealer) {
    dealer = nextSeat(state.dealer);
  } else if (
    state.phase === "draw-game" &&
    state.ruleset === "wenzhou" &&
    (state.wenzhouRules?.scoringTiers ?? false) &&
    state.players.some((p) => p.melds.some((m) => m.kind === "gang"))
  ) {
    dealer = nextSeat(state.dealer);
  }

  let scores: number[];
  if (state.ruleset === "wenzhou" && (state.wenzhouRules?.scoringTiers ?? false)) {
    const baseStake = wenzhouEffectiveBaseStake(state);
    let multiplier: 1 | 2 | 4 = 1;
    let handDeltas = [0, 0, 0, 0];
    if (state.phase === "won") {
      multiplier = wenzhouHandMultiplier(state);
      handDeltas = wenzhouHandDeltas(state, multiplier, baseStake);
    }
    const caishenDeltas =
      state.wenzhouRules!.caishenQian && (state.phase === "won" || state.phase === "draw-game")
        ? wenzhouCaishenDeltas(state, multiplier, baseStake)
        : [0, 0, 0, 0];
    const dingdiDeltas = state.wenzhouRules!.maidiDingdi ? wenzhouDingdiDeltas(state) : [0, 0, 0, 0];
    scores = state.scores.map((s, i) => s + handDeltas[i]! + caishenDeltas[i]! + dingdiDeltas[i]!);
  } else if (state.ruleset === "wenzhou") {
    scores = state.scores.map((s, i) => (state.phase === "won" && state.winner === i ? s + 1 : s));
  } else {
    const settlement = settleScore(state);
    scores = settlement ? state.scores.map((s, i) => s + settlement.deltas[i]!) : [...state.scores];
  }

  const dealerChanged = dealer !== state.dealer;
  let dealerTermsThisRound = state.dealerTermsThisRound;
  let prevalentWind = state.prevalentWind;
  let roundsCompleted = state.roundsCompleted;
  if (dealerChanged) {
    if (dealerTermsThisRound >= 4) {
      prevalentWind = WIND_ORDER[(WIND_ORDER.indexOf(state.prevalentWind) + 1) % 4]!;
      roundsCompleted += 1;
      dealerTermsThisRound = 1;
    } else {
      dealerTermsThisRound += 1;
    }
  }
  const dealerStreak = dealerChanged ? 1 : state.dealerStreak + 1;

  return {
    seed,
    dealer,
    prevalentWind,
    roundNumber: state.roundNumber + 1,
    dealerTermsThisRound,
    roundsCompleted,
    dealerStreak,
    scores,
    minFan: state.minFan,
    noFlowersBonus: state.noFlowersBonus,
    halfSpicy: state.halfSpicy,
    consecutiveDealerBonus: state.consecutiveDealerBonus,
    fanCap: state.fanCap,
    useFlowers: state.wall.length > 136,
    ruleset: state.ruleset,
    wenzhouRules: state.wenzhouRules ?? undefined,
  };
}
