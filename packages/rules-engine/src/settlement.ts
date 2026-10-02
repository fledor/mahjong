import type { FanValue } from "./hongkong-scoring.js";
import { settleMcrScore, type McrSettlement } from "./mcr-game.js";
import { SEATS, nextSeat, type GameConfig, type GameState, type Seat, type WenzhouGameState, type WinRecord } from "./state.js";
import { Wind, totalTileCount } from "./tiles.js";
import {
  canCompleteWenzhouEightPairs,
  canCompleteWenzhouHand,
  eightPairsUsesPhysicalWildcard,
  isWenzhouAllTriplets,
  usesPhysicalWildcard,
} from "./wenzhou.js";
import { scoreWinner } from "./win.js";

export interface SettlementPayment {
  seat: Seat;
  points: number;
  dealerDoubled: boolean;
}

export interface Settlement {
  ruleset: "hongkong";
  winner: Seat;
  winnerType: "hu" | "zimo";
  fan: FanValue;
  /* The winner's total gain. */
  points: number;
  deltas: number[];
  base: number;
  payments: SettlementPayment[];
}

/* Base points double per fan up to 2 ** capFan. Half spicy (半辣) doubles only every second fan
 * after four: each odd fan pays 1.5x the fan below and each even fan 2x the fan two below. */
export function fanToPoints(fan: FanValue, { capFan = 10, halfSpicy = false }: { capFan?: number; halfSpicy?: boolean } = {}): number {
  const capPoints = 2 ** capFan;
  if (fan === "limit") return capPoints;
  if (!halfSpicy || fan <= 4) return Math.min(2 ** fan, capPoints);
  const points = 16 * 2 ** Math.floor((fan - 4) / 2) * (fan % 2 === 0 ? 1 : 1.5);
  return Math.min(points, capPoints);
}

export function settleScore(state: GameState): Settlement | McrSettlement | null {
  if (state.ruleset === "mcr") return settleMcrScore(state);
  const score = scoreWinner(state);
  if (state.ruleset !== "hongkong" || !score || !state.win) return null;
  const { seat: winner, type, discarder } = state.win;
  const base = fanToPoints(score.fan, { capFan: state.hongKong.fanCap, halfSpicy: state.hongKong.halfSpicy });
  const payers = type === "zimo" ? SEATS.filter((s) => s !== winner) : discarder === null ? [] : [discarder];
  if (payers.length === 0) return null;
  const deltas = [0, 0, 0, 0];
  const payments = payers.map((seat): SettlementPayment => {
    const dealerDoubled = winner === state.dealer || seat === state.dealer;
    const points = dealerDoubled ? 2 * base : base;
    deltas[winner]! += points;
    deltas[seat]! -= points;
    return { seat, points, dealerDoubled };
  });
  return { ruleset: "hongkong", winner, winnerType: type, fan: score.fan, points: deltas[winner]!, deltas, base, payments };
}

const WENZHOU_STAKE_STEP = 2;

function wenzhouBaseStake(state: WenzhouGameState): number {
  const progression = Math.min(WENZHOU_STAKE_STEP * state.dealerStreak, 8);
  return state.wenzhou.maidiActive ? progression + WENZHOU_STAKE_STEP : progression;
}

function wenzhouDingdiDeltas(state: WenzhouGameState): number[] {
  const deltas = [0, 0, 0, 0];
  if (!state.win || state.win.seat === state.dealer) return deltas;
  for (const seat of state.wenzhou.dingdiSeats) {
    deltas[seat]! += WENZHOU_STAKE_STEP;
    deltas[state.dealer]! -= WENZHOU_STAKE_STEP;
  }
  return deltas;
}

function wenzhouHandMultiplier(state: WenzhouGameState, win: WinRecord): 1 | 2 | 4 {
  if (win.heavenly || win.earthly) return 4;
  const { jokerTile } = state.wenzhou;
  const winner = state.players[win.seat]!;
  const meldsNeeded = 5 - winner.melds.length;
  const counts = Uint8Array.from(winner.concealed);
  if (win.type === "hu" && win.tile !== null) counts[win.tile]!++;

  const eightPairs = winner.melds.length === 0 && !canCompleteWenzhouHand(counts, meldsNeeded, jokerTile) &&
    canCompleteWenzhouEightPairs(counts, jokerTile);
  if (eightPairs) {
    if (!eightPairsUsesPhysicalWildcard(counts, jokerTile)) return 4;
    return win.type === "zimo" ? 2 : 1;
  }
  // Single Wait All Melded: five exposed melds and a real single tile waiting on its pair.
  if (
    win.type === "hu" &&
    winner.melds.length === 5 &&
    winner.melds.every((m) => m.exposed) &&
    totalTileCount(winner.concealed) === 1 &&
    winner.concealed[jokerTile] !== 1
  ) {
    return 4;
  }
  if (isWenzhouAllTriplets(meldsNeeded, winner.melds, counts, jokerTile)) return 4;
  if (win.type === "zimo" || win.robbingGang) return 2;
  const meldJoker = winner.melds.some((m) => m.tiles.includes(jokerTile));
  return !meldJoker && !usesPhysicalWildcard(counts, meldsNeeded, jokerTile) ? 2 : 1;
}

function wenzhouHandDeltas(state: WenzhouGameState, win: WinRecord, amount: number): number[] {
  const deltas = [0, 0, 0, 0];
  const total = win.type === "zimo" ? amount * 3 : amount;
  const liable = win.seat === state.dealer && state.wenzhou.rules.sanBei
    ? SEATS.filter((s) => s !== state.dealer && state.wenzhou.sanBeiPoints[s]! >= 3)
    : [];
  const payers = liable.length > 0 ? liable : win.type === "zimo" ? SEATS.filter((s) => s !== win.seat) : win.discarder === null ? [] : [win.discarder];
  for (const seat of payers) deltas[seat]! -= total / payers.length;
  if (payers.length > 0) deltas[win.seat]! += total;
  return deltas;
}

function wenzhouCaishenDeltas(state: WenzhouGameState, multiplier: number, stake: number): number[] {
  const { jokerTile } = state.wenzhou;
  const perJoker = stake * (multiplier === 4 ? 2 : 1);
  const deltas = [0, 0, 0, 0];
  for (const holder of SEATS) {
    const player = state.players[holder]!;
    let held = player.concealed[jokerTile]! + player.melds.flatMap((m) => m.tiles).filter((t) => t === jokerTile).length;
    if (state.win?.seat === holder && state.win.type === "hu" && state.win.tile === jokerTile) held++;
    for (const payer of SEATS) {
      if (payer === holder) continue;
      deltas[holder]! += held * perJoker;
      deltas[payer]! -= held * perJoker;
    }
  }
  return deltas;
}

function wenzhouScoreDeltas(state: WenzhouGameState): number[] {
  const { rules } = state.wenzhou;
  if (!rules.scoringTiers) return SEATS.map((seat) => (state.win?.seat === seat ? 1 : 0));
  const stake = wenzhouBaseStake(state);
  const multiplier = state.win ? wenzhouHandMultiplier(state, state.win) : 1;
  const parts = [
    state.win ? wenzhouHandDeltas(state, state.win, stake * multiplier) : [0, 0, 0, 0],
    rules.caishenQian ? wenzhouCaishenDeltas(state, multiplier, stake) : [0, 0, 0, 0],
    rules.maidiDingdi ? wenzhouDingdiDeltas(state) : [0, 0, 0, 0],
  ];
  return SEATS.map((seat) => parts.reduce((sum, deltas) => sum + deltas[seat]!, 0));
}

function scoreDeltas(state: GameState): number[] {
  if (state.ruleset === "wenzhou") return wenzhouScoreDeltas(state);
  return settleScore(state)?.deltas ?? [0, 0, 0, 0];
}

function nextDealer(state: GameState): Seat {
  const passes =
    state.ruleset === "mcr" ||
    (state.win !== null && state.win.seat !== state.dealer) ||
    (state.phase === "draw-game" &&
      state.ruleset === "wenzhou" &&
      state.wenzhou.rules.scoringTiers &&
      state.players.some((p) => p.melds.some((m) => m.kind === "gang")));
  return passes ? nextSeat(state.dealer) : state.dealer;
}

/* The next hand's configuration after `state` ends. A round is four distinct dealers, however
 * many hands each holds the deal; the prevalent wind then advances. */
export function nextHandConfig(state: GameState, seed?: number): GameConfig {
  const dealer = nextDealer(state);
  const deltas = scoreDeltas(state);
  const dealerChanged = dealer !== state.dealer;
  const roundEnds = dealerChanged && state.dealerTermsThisRound >= 4;
  return {
    seed,
    ruleset: state.ruleset,
    dealer,
    prevalentWind: roundEnds ? Wind[(Wind.indexOf(state.prevalentWind) + 1) % 4]! : state.prevalentWind,
    handNumber: state.handNumber + 1,
    dealerTermsThisRound: roundEnds ? 1 : dealerChanged ? state.dealerTermsThisRound + 1 : state.dealerTermsThisRound,
    roundsCompleted: state.roundsCompleted + (roundEnds ? 1 : 0),
    dealerStreak: dealerChanged ? 1 : state.dealerStreak + 1,
    scores: state.scores.map((score, seat) => score + deltas[seat]!),
    ...(state.ruleset === "hongkong" ? state.hongKong : {}),
    ...(state.ruleset === "wenzhou" ? { wenzhouRules: state.wenzhou.rules } : {}),
  };
}
