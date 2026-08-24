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


export type Seat = 0 | 1 | 2 | 3;

export const SEATS: readonly Seat[] = [0, 1, 2, 3];

export const WIND_ORDER: readonly WindName[] = ["dong", "nan", "xi", "bei"];

export function seatWindOf(seat: Seat, dealer: Seat): WindName {
  return WIND_ORDER[(seat - dealer + 4) % 4]!;
}

export const DEAD_WALL_SIZE = 14;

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
  pendingClaim: Claim | null;
  pendingGang: { seat: Seat; tile: TileId } | null;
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
}

export function createGame(config: GameConfig = {}): GameState {
  const wall = buildFullWall(config.useFlowers ?? true);
  shuffle(wall, config.seed);
  const players = emptyPlayers();
  let idx = 0;
  for (const seat of SEATS) {
    let dealt = 0;
    while (dealt < 13) {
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
    pendingClaim: null,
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
  };
}

export function tilesRemaining(state: GameState): number {
  return state.wall.length - DEAD_WALL_SIZE - state.wallIndex;
}

export function getLegalActions(state: GameState): Action[] {
  switch (state.phase) {
    case "draw":
      return [{ type: "draw" }];
    case "discard": {
      const player = state.players[state.current]!;
      const actions: Action[] = [];
      for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
        if (player.concealed[tile]! > 0) actions.push({ type: "discard", tile });
      }
      if (
        state.allowSelfDrawWin &&
        canWin(player) &&
        meetsMinFan(winningFan(state, state.current, true), state.minFan)
      ) {
        actions.push({ type: "zimo" });
      }
      for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
        if (player.concealed[tile]! >= 4) actions.push({ type: "gang", tile, added: false });
      }
      for (const meld of player.melds) {
        if (meld.kind === "peng" && player.concealed[meld.tiles[0]!]! >= 1) {
          actions.push({ type: "gang", tile: meld.tiles[0]!, added: true });
        }
      }
      if (player.flowers.length === 7) actions.push({ type: "flower-win" });
      return actions;
    }
    case "claim": {
      if (!state.pendingClaim || !state.lastDiscard) return [];
      const actions: Action[] = [];
      const tile = state.lastDiscard.tile;
      if (state.pendingClaim.type === "chi") {
        const chis = possibleChis(state.players[state.pendingClaim.seat]!, tile);
        for (const meld of chis) actions.push({ type: "claim", meld });
      } else if (state.pendingClaim.type === "gang") {
        actions.push({ type: "claim", meld: [tile, tile, tile, tile] });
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

export function applyAction(state: GameState, action: Action): GameState {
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
      return applyClaim(state, action.meld);
    case "pass":
      return pass(state);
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

function takeReplacement(state: GameState): { state: GameState; tile: TileId } | null {
  if (state.replacementDraws >= DEAD_WALL_SIZE) return null;
  const tile = state.wall[state.wall.length - 1 - state.replacementDraws]!;
  return { state: { ...state, replacementDraws: state.replacementDraws + 1 }, tile };
}

function draw(state: GameState): GameState {
  let s: GameState = { ...state, players: clonePlayers(state.players) };
  if (s.wallIndex >= s.wall.length - DEAD_WALL_SIZE) {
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
    wallExhausted: s.wallIndex >= s.wall.length - DEAD_WALL_SIZE,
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
    gangStreak: s.gangStreak + 1,
    phase: "discard",
    allowSelfDrawWin: true,
  };
}

function applyConcealedGang(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const p = players[state.current]!;
  p.concealed[tile]! -= 4;
  p.melds.push({ kind: "gang", tiles: [tile, tile, tile, tile], exposed: false });
  const dealerKongedBeforeFirstDiscard =
    state.dealerKongedBeforeFirstDiscard ||
    (state.current === state.dealer && state.discards === 0);
  return drawReplacement({ ...state, dealerKongedBeforeFirstDiscard }, players);
}

function upgradePeng(player: PlayerState, tile: TileId): void {
  const peng = player.melds.find((m) => m.kind === "peng" && m.tiles[0] === tile);
  if (!peng) throw new Error(`no exposed peng of tile ${tile} to upgrade`);
  peng.kind = "gang";
  peng.tiles = [tile, tile, tile, tile];
}

function findRobber(state: GameState, tile: TileId): Seat | null {
  for (let step = 1; step <= 3; step++) {
    const seat = ((state.current + step) % 4) as Seat;
    if (canWin(state.players[seat]!, tile)) return seat;
  }
  return null;
}

function applyAddedGang(state: GameState, tile: TileId): GameState {
  const robber = findRobber(state, tile);
  const players = clonePlayers(state.players);
  players[state.current]!.concealed[tile]!--;
  if (robber !== null) {
    return {
      ...state,
      players,
      lastDiscard: { seat: state.current, tile },
      pendingClaim: { seat: robber, type: "hu" },
      pendingGang: { seat: state.current, tile },
      phase: "claim",
      allowSelfDrawWin: false,
    };
  }
  upgradePeng(players[state.current]!, tile);
  return drawReplacement(state, players);
}

function computeClaim(
  state: GameState,
  discarder: Seat,
  tile: TileId,
  players: PlayerState[],
): Claim | null {
  for (let step = 1; step <= 3; step++) {
    const seat = ((discarder + step) % 4) as Seat;
    if (
      canWin(players[seat]!, tile) &&
      meetsMinFan(winningFan(state, seat, false, tile), state.minFan)
    ) {
      return { seat, type: "hu" };
    }
  }
  for (let step = 1; step <= 3; step++) {
    const seat = ((discarder + step) % 4) as Seat;
    if (players[seat]!.concealed[tile]! >= 3) return { seat, type: "gang" };
    if (players[seat]!.concealed[tile]! >= 2) return { seat, type: "peng" };
  }
  const next = nextSeat(discarder);
  if (possibleChis(players[next]!, tile).length > 0) return { seat: next, type: "chi" };
  return null;
}

function discard(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const seat = state.current;
  players[seat]!.concealed[tile]!--;
  players[seat]!.discards.push(tile);
  const pendingClaim = computeClaim(state, seat, tile, players);
  const base = {
    ...state,
    players,
    lastDiscard: { seat, tile },
    discards: state.discards + 1,
    gangStreak: 0,
    allowSelfDrawWin: false,
  };
  if (pendingClaim) {
    return { ...base, pendingClaim, phase: "claim" };
  }
  return { ...base, current: nextSeat(seat), phase: "draw" };
}

function applyClaim(state: GameState, meld: TileId[]): GameState {
  const claim = state.pendingClaim;
  const discarded = state.lastDiscard;
  if (!claim || !discarded) return state;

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
    pendingClaim: null,
    pendingGang: null,
  };

  if (claim.type === "gang") {
    return drawReplacement(base, players);
  }
  return { ...base, gangStreak: 0, phase: "discard", allowSelfDrawWin: false };
}

function pass(state: GameState): GameState {
  if (state.pendingGang) {
    const players = clonePlayers(state.players);
    upgradePeng(players[state.pendingGang.seat]!, state.pendingGang.tile);
    return drawReplacement(
      { ...state, players, lastDiscard: null, pendingClaim: null, pendingGang: null },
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
    pendingClaim: null,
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
    pendingClaim: null,
    pendingGang: null,
  };
}

export function scoreWinner(state: GameState): HongKongScore | null {
  if (state.phase !== "won" || state.winner === null) {
    return null;
  }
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

  const settlement = settleScore(state);
  const scores = settlement
    ? state.scores.map((s, i) => s + settlement.deltas[i]!)
    : [...state.scores];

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
  };
}
