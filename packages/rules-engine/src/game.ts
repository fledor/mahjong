import {
  TILE_TYPE_COUNT,
  TileId,
  WindName,
  buildFullWall,
  canStartChi,
  isFlower,
  isSuited,
  totalTileCount,
} from "./tiles.js";
import { decomposeStandardHand } from "./decomposition.js";
import { scoreHongKongHand, HongKongScore } from "./hongkong-scoring.js";
import {
  canCompleteWenzhouHand,
  isWildcard,
  possibleWenzhouChis,
  possibleWenzhouChisFromWildcard,
  spendForIdentity,
  wenzhouUniformClaimTargets,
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
}

export interface PlayerState {
  concealed: Uint8Array;
  melds: MeldedSet[];
  discards: TileId[];
  flowers: TileId[];
}

export type Phase = "draw" | "discard" | "claim" | "won" | "draw-game";

export type Ruleset = "hongkong" | "wenzhou";

export type ClaimType = "hu" | "peng" | "chi" | "gang";

export interface Claim {
  seat: Seat;
  type: ClaimType;
}

export interface GameState {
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
  dealerKongedBeforeFirstDiscard: boolean;
  scores: number[];
  minFan: number;
  noFlowersBonus: boolean;
  consecutiveDealerBonus: boolean;
  ruleset: Ruleset;
  jokerTile: TileId | null;
}

export type Action =
  | { type: "draw" }
  | { type: "discard"; tile: TileId }
  | { type: "zimo" }
  | { type: "flower-win" }
  | { type: "gang"; tile: TileId; added: boolean }
  | { type: "claim"; meld: TileId[] }
  | { type: "pass" };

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

export function winningCounts(player: PlayerState): Uint8Array {
  const counts = fullHandCounts(player);
  for (const meld of player.melds) {
    if (meld.kind === "gang") counts[meld.tiles[0]!]!--;
  }
  return counts;
}

function hasConcealedWinShape(player: PlayerState, extraTile?: TileId): boolean {
  const counts = Uint8Array.from(player.concealed);
  if (extraTile !== undefined) counts[extraTile]!++;
  const meldsNeeded = 4 - player.melds.length;
  if (totalTileCount(counts) !== meldsNeeded * 3 + 2) return false;
  return decomposeStandardHand(counts).length > 0;
}

export function canWin(player: PlayerState, extraTile?: TileId): boolean {
  return hasConcealedWinShape(player, extraTile);
}

function winningFan(
  state: GameState,
  seat: Seat,
  selfDrawn: boolean,
  extraTile?: TileId,
): number | "limit" | null {
  const player = state.players[seat]!;
  if (!hasConcealedWinShape(player, extraTile)) return null;
  const counts = winningCounts(player);
  if (extraTile !== undefined) counts[extraTile]!++;
  const result = scoreHongKongHand(counts, {
    seatWind: seatWindOf(seat, state.dealer),
    prevalentWind: state.prevalentWind,
    selfDrawn,
    fullyConcealed: player.melds.every((m) => !m.exposed),
    gangCount: player.melds.filter((m) => m.kind === "gang").length,
    winByGang: selfDrawn && state.gangStreak >= 1,
    winByDoubleGang: selfDrawn && state.gangStreak >= 2,
    flowers: player.flowers,
  });
  return result ? result.fan : null;
}

function meetsMinFan(fan: number | "limit" | null, minFan: number): boolean {
  if (fan === null) return false;
  if (minFan <= 0) return true;
  if (fan === "limit") return true;
  return fan >= minFan;
}

function hasConcealedWenzhouWinShape(state: GameState, player: PlayerState, extraTile?: TileId): boolean {
  const counts = Uint8Array.from(player.concealed);
  if (extraTile !== undefined) counts[extraTile]!++;
  const meldsNeeded = 5 - player.melds.length;
  if (totalTileCount(counts) !== meldsNeeded * 3 + 2) return false;
  return canCompleteWenzhouHand(counts, meldsNeeded, state.jokerTile!);
}

function canPlayerWin(state: GameState, player: PlayerState, extraTile?: TileId): boolean {
  if (state.ruleset === "wenzhou") return hasConcealedWenzhouWinShape(state, player, extraTile);
  return canWin(player, extraTile);
}

function meetsWinRequirement(
  state: GameState,
  seat: Seat,
  player: PlayerState,
  selfDrawn: boolean,
  extraTile?: TileId,
): boolean {
  if (!canPlayerWin(state, player, extraTile)) return false;
  if (state.ruleset === "wenzhou") return true;
  return meetsMinFan(winningFan(state, seat, selfDrawn, extraTile), state.minFan);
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
    melds: p.melds.map((m) => ({ kind: m.kind, tiles: [...m.tiles], exposed: m.exposed })),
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
  consecutiveDealerBonus?: boolean;
  ruleset?: Ruleset;
}

function dealSize(ruleset: Ruleset): number {
  return ruleset === "wenzhou" ? 16 : 13;
}

export function createGame(config: GameConfig = {}): GameState {
  const ruleset = config.ruleset ?? "hongkong";
  const wall = buildFullWall(config.useFlowers ?? true);
  shuffle(wall, config.seed);
  const jokerTile = ruleset === "wenzhou" ? wall[wall.length - 1]! : null;
  const players = emptyPlayers();
  let idx = 0;
  const toDeal = dealSize(ruleset);
  for (const seat of SEATS) {
    let dealt = 0;
    while (dealt < toDeal) {
      const tile = wall[idx++]!;
      if (isFlower(tile)) {
        players[seat]!.flowers.push(tile);
      } else {
        players[seat]!.concealed[tile]!++;
        dealt++;
      }
    }
  }
  const dealer = config.dealer ?? 0;
  return {
    wall,
    wallIndex: idx,
    replacementDraws: 0,
    gangStreak: 0,
    discards: 0,
    wallExhausted: false,
    players,
    dealer,
    prevalentWind: config.prevalentWind ?? "dong",
    current: dealer,
    phase: "draw",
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
    dealerKongedBeforeFirstDiscard: false,
    scores: config.scores ?? [0, 0, 0, 0],
    minFan: config.minFan ?? 0,
    noFlowersBonus: config.noFlowersBonus ?? false,
    consecutiveDealerBonus: config.consecutiveDealerBonus ?? false,
    ruleset,
    jokerTile,
  };
}

export function tilesRemaining(state: GameState): number {
  return state.wall.length - state.wallIndex - state.replacementDraws;
}

export function getLegalActions(state: GameState, seat: Seat): Action[] {
  switch (state.phase) {
    case "draw":
      return seat === state.current ? [{ type: "draw" }] : [];
    case "discard": {
      if (seat !== state.current) return [];
      const player = state.players[state.current]!;
      const actions: Action[] = [];
      for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
        if (player.concealed[tile]! > 0) actions.push({ type: "discard", tile });
      }
      if (state.allowSelfDrawWin && meetsWinRequirement(state, state.current, player, true)) {
        actions.push({ type: "zimo" });
      }
      for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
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
        if (meld.kind !== "peng") continue;
        const anchor = meld.tiles[0]!;
        const eligible =
          state.ruleset === "wenzhou"
            ? spendForIdentity(player.concealed, anchor, 1, state.jokerTile!) !== null
            : player.concealed[anchor]! >= 1;
        if (eligible) actions.push({ type: "gang", tile: anchor, added: true });
      }
      if (player.flowers.length === 7) actions.push({ type: "flower-win" });
      return actions;
    }
    case "claim": {
      const own = currentlyOfferedClaims(state.openClaims).find((c) => c.seat === seat);
      if (!own || !state.lastDiscard) return [];
      const actions: Action[] = [];
      const tile = state.lastDiscard.tile;
      const claimant = state.players[own.seat]!;
      const fromWildcard = state.ruleset === "wenzhou" && isWildcard(tile, state.jokerTile!);
      if (own.type === "chi") {
        const chis = fromWildcard
          ? possibleWenzhouChisFromWildcard(claimant.concealed, tile, state.jokerTile!)
          : state.ruleset === "wenzhou"
            ? possibleWenzhouChis(claimant.concealed, tile, state.jokerTile!)
            : possibleChis(claimant, tile);
        for (const meld of chis) actions.push({ type: "claim", meld });
      } else if (own.type === "gang") {
        const melds =
          state.ruleset === "wenzhou"
            ? uniformClaimMelds(claimant.concealed, tile, 4, state.jokerTile!, fromWildcard)
            : [[tile, tile, tile, tile]];
        for (const meld of melds) actions.push({ type: "claim", meld });
      } else {
        const melds =
          state.ruleset === "wenzhou"
            ? uniformClaimMelds(claimant.concealed, tile, 3, state.jokerTile!, fromWildcard)
            : [[tile, tile, tile]];
        for (const meld of melds) actions.push({ type: "claim", meld });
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
  }
}

function revealFlower(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  players[state.current]!.flowers.push(tile);
  if (players[state.current]!.flowers.length >= 8) {
    return finishWin({ ...state, players }, state.current, "zimo", null, {
      eightImmortals: true,
    });
  }
  return { ...state, players };
}

function wallDepleted(state: GameState): boolean {
  return state.wallIndex + state.replacementDraws >= state.wall.length;
}

function takeReplacement(state: GameState): { state: GameState; tile: TileId } | null {
  if (wallDepleted(state)) return null;
  const tile = state.wall[state.wall.length - 1 - state.replacementDraws]!;
  return { state: { ...state, replacementDraws: state.replacementDraws + 1 }, tile };
}

function draw(state: GameState): GameState {
  let s: GameState = { ...state, players: clonePlayers(state.players) };
  if (wallDepleted(s)) {
    return { ...s, phase: "draw-game" };
  }
  let tile = s.wall[s.wallIndex]!;
  s = { ...s, wallIndex: s.wallIndex + 1 };
  while (isFlower(tile)) {
    s = revealFlower(s, tile);
    if (s.phase === "won") return s;
    const r = takeReplacement(s);
    if (r === null) return { ...s, phase: "draw-game" };
    s = r.state;
    tile = r.tile;
  }
  s.players[s.current]!.concealed[tile]!++;
  return {
    ...s,
    lastDraw: tile,
    wallExhausted: wallDepleted(s),
    gangStreak: 0,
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
    s = revealFlower(s, tile);
    if (s.phase === "won") return s;
    const r2 = takeReplacement(s);
    if (r2 === null) return { ...s, phase: "draw-game" };
    s = r2.state;
    tile = r2.tile;
  }
  s.players[s.current]!.concealed[tile]!++;
  return {
    ...s,
    lastDraw: tile,
    wallExhausted: wallDepleted(s),
    gangStreak: s.gangStreak + 1,
    phase: "discard",
    allowSelfDrawWin: true,
  };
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
  const dealerKongedBeforeFirstDiscard =
    state.dealerKongedBeforeFirstDiscard ||
    (state.current === state.dealer && state.discards === 0);
  return drawReplacement({ ...state, dealerKongedBeforeFirstDiscard }, players);
}

function upgradePeng(player: PlayerState, tile: TileId, addedTile: TileId): void {
  const peng = player.melds.find((m) => m.kind === "peng" && m.tiles[0] === tile);
  if (!peng) throw new Error(`no exposed peng of tile ${tile} to upgrade`);
  peng.kind = "gang";
  peng.tiles = [...peng.tiles, addedTile];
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
    if (canPlayerWin(state, state.players[seat]!, tile)) claims.push({ seat, type: "hu" });
  }
  return claims;
}

function applyAddedGang(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const player = players[state.current]!;
  const addedTile =
    state.ruleset === "wenzhou" ? spendForIdentity(player.concealed, tile, 1, state.jokerTile!)![0]! : tile;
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
  upgradePeng(player, tile, addedTile);
  return drawReplacement(state, players);
}

function uniformClaimMelds(
  concealed: Uint8Array,
  tile: TileId,
  count: number,
  jokerTile: TileId,
  fromWildcard: boolean,
): TileId[][] {
  if (!fromWildcard) {
    return [[tile, ...spendForIdentity(concealed, tile, count - 1, jokerTile)!]];
  }
  return wenzhouUniformClaimTargets(concealed, count, jokerTile).map((x) => [
    ...spendForIdentity(concealed, x, count - 1, jokerTile)!,
    tile,
  ]);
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
    if (state.ruleset === "wenzhou" && isWildcard(tile, state.jokerTile!)) {
      if (wenzhouUniformClaimTargets(concealed, 4, state.jokerTile!).length > 0) {
        claims.push({ seat, type: "gang" });
      } else if (wenzhouUniformClaimTargets(concealed, 3, state.jokerTile!).length > 0) {
        claims.push({ seat, type: "peng" });
      }
    } else if (state.ruleset === "wenzhou") {
      if (spendForIdentity(concealed, tile, 3, state.jokerTile!) !== null) {
        claims.push({ seat, type: "gang" });
      } else if (spendForIdentity(concealed, tile, 2, state.jokerTile!) !== null) {
        claims.push({ seat, type: "peng" });
      }
    } else if (concealed[tile]! >= 3) {
      claims.push({ seat, type: "gang" });
    } else if (concealed[tile]! >= 2) {
      claims.push({ seat, type: "peng" });
    }
  }
  const next = nextSeat(discarder);
  const nextConcealed = players[next]!.concealed;
  const chiCount =
    state.ruleset === "wenzhou" && isWildcard(tile, state.jokerTile!)
      ? possibleWenzhouChisFromWildcard(nextConcealed, tile, state.jokerTile!).length
      : state.ruleset === "wenzhou"
        ? possibleWenzhouChis(nextConcealed, tile, state.jokerTile!).length
        : possibleChis(players[next]!, tile).length;
  if (!hasEntry(next) && chiCount > 0) {
    claims.push({ seat: next, type: "chi" });
  }
  return claims;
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
  return {
    ...base,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    current: nextSeat(seat),
    phase: "draw",
  };
}

function finalizeClaim(state: GameState, claim: Claim, meld: TileId[]): GameState {
  const discarded = state.lastDiscard;
  if (!discarded) return state;

  if (claim.type === "hu") {
    return finishWin(state, claim.seat, "hu", discarded.tile, {
      robbingGang: state.pendingGang !== null,
    });
  }

  const players = clonePlayers(state.players);
  const claimant = players[claim.seat]!;

  const toRemove = new Uint8Array(TILE_TYPE_COUNT);
  for (const tile of meld) toRemove[tile]!++;
  toRemove[discarded.tile]!--;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    claimant.concealed[tile]! -= toRemove[tile]!;
  }

  claimant.melds.push({
    kind: claim.type === "chi" ? "chi" : claim.type === "gang" ? "gang" : "peng",
    tiles: [...meld],
    exposed: true,
  });
  players[discarded.seat]!.discards.pop();

  const base: GameState = {
    ...state,
    players,
    current: claim.seat,
    lastDiscard: null,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
  };

  if (claim.type === "gang") {
    return drawReplacement(base, players);
  }
  return { ...base, gangStreak: 0, phase: "discard", allowSelfDrawWin: false };
}

function applyClaim(state: GameState, seat: Seat, meld: TileId[]): GameState {
  const own = currentlyOfferedClaims(state.openClaims).find((c) => c.seat === seat);
  if (!own) return state;
  const openClaims = state.openClaims.filter((c) => c.seat !== seat);

  const higherStillOpen = openClaims.some((c) => claimTier(c.type) < claimTier(own.type));
  if (!higherStillOpen) {
    return finalizeClaim({ ...state, openClaims }, own, meld);
  }
  return { ...state, openClaims, provisionalClaim: own, provisionalMeld: meld };
}

function pass(state: GameState, seat: Seat): GameState {
  const openClaims = state.openClaims.filter((c) => c.seat !== seat);

  if (state.provisionalClaim) {
    const stillHigher = openClaims.some(
      (c) => claimTier(c.type) < claimTier(state.provisionalClaim!.type),
    );
    if (!stillHigher) {
      return finalizeClaim({ ...state, openClaims }, state.provisionalClaim, state.provisionalMeld!);
    }
    return { ...state, openClaims };
  }

  if (openClaims.length > 0) {
    return { ...state, openClaims };
  }

  if (state.pendingGang) {
    const players = clonePlayers(state.players);
    upgradePeng(players[state.pendingGang.seat]!, state.pendingGang.tile, state.pendingGang.addedTile);
    return drawReplacement(
      {
        ...state,
        players,
        lastDiscard: null,
        openClaims: [],
        provisionalClaim: null,
        provisionalMeld: null,
        pendingGang: null,
      },
      players,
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
    earthlyHand: type === "hu" && state.discards === 1 && !state.dealerKongedBeforeFirstDiscard,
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
  if (state.ruleset === "wenzhou") return null;
  if (state.eightImmortals) {
    return { fan: "limit", entries: [{ name: "Eight Immortals", fan: "limit" }] };
  }
  if (state.flowerHand) {
    return { fan: 3, entries: [{ name: "Flower Hand", fan: 3 }] };
  }
  if (state.winnerType === null) return null;
  const player = state.players[state.winner]!;
  const counts = winningCounts(player);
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
  });
}

export interface SettlementConfig {
  capFan?: number;
  capPoints?: number;
}

export interface Settlement {
  winner: Seat;
  winnerType: "hu" | "zimo";
  fan: HongKongScore["fan"];
  points: number;
  deltas: number[];
}

export function fanToPoints(fan: HongKongScore["fan"], config: SettlementConfig = {}): number {
  const capFan = config.capFan ?? 8;
  const capPoints = config.capPoints ?? 256;
  if (fan === "limit") return capPoints;
  if (fan >= capFan) return capPoints;
  return 2 ** fan;
}

export function settleScore(state: GameState, config: SettlementConfig = {}): Settlement | null {
  if (state.phase !== "won" || state.winner === null || state.winnerType === null) {
    return null;
  }
  const score = scoreWinner(state);
  if (!score) return null;
  const winner = state.winner;
  const base = fanToPoints(score.fan, config);
  const deltas = [0, 0, 0, 0];

  if (state.winnerType === "zimo") {
    const winnerIsDealer = winner === state.dealer;
    for (const seat of SEATS) {
      if (seat === winner) continue;
      const pay = winnerIsDealer ? 2 * base : seat === state.dealer ? 2 * base : base;
      deltas[winner]! += pay;
      deltas[seat]! -= pay;
    }
  } else {
    const payer = state.discarderSeat;
    if (payer === null) return null;
    const pay = winner === state.dealer || payer === state.dealer ? 2 * base : base;
    deltas[winner]! += pay;
    deltas[payer]! -= pay;
  }

  return { winner, winnerType: state.winnerType, fan: score.fan, points: deltas[winner]!, deltas };
}

export function nextHandConfig(state: GameState, seed?: number): GameConfig {
  let dealer = state.dealer;
  if (state.phase === "won" && state.winner !== null && state.winner !== state.dealer) {
    dealer = nextSeat(state.dealer);
  }

  let scores: number[];
  if (state.ruleset === "wenzhou") {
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
    consecutiveDealerBonus: state.consecutiveDealerBonus,
    useFlowers: state.wall.length > 136,
    ruleset: state.ruleset,
  };
}
