import type { FanValue } from "./hongkong-scoring.js";
import { isDealerNinthWin } from "./classical-scoring.js";
import { classicalSettlement, type ClassicalSettlement } from "./classical-settlement.js";
import { settleMcrScore, type McrSettlement } from "./mcr-game.js";
import { SEATS, nextSeat, type GameConfig, type GameState, type PlayerState, type Seat, type WenzhouGameState, type WinRecord } from "./state.js";
import { Wind, totalTileCount, type TileId } from "./tiles.js";
import {
  canCompleteWenzhouEightPairs,
  canCompleteWenzhouHand,
  eightPairsUsesPhysicalWildcard,
  isWenzhouAllTriplets,
  usesPhysicalWildcard,
} from "./wenzhou.js";
import { finishWin, scoreWinner } from "./win.js";

export interface SettlementPayment {
  seat: Seat;
  points: number;
}

export interface Settlement {
  ruleset: "hongkong";
  winner: Seat;
  winnerType: "hu" | "zimo";
  fan: FanValue;
  /* The winner's total gain. */
  points: number;
  deltas: number[];
  /* What each self-draw payer pays; the discarder of a discard win pays double. */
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

/* Hong Kong: the discarder pays double the base; on a self-draw each opponent pays the base. The dealer
 * pays and receives the same as other seats. MCR and classical have their own settlements; Wenzhou
 * settles only through `nextHandConfig`. */
export function settleScore(state: GameState): Settlement | McrSettlement | ClassicalSettlement | null {
  if (state.ruleset === "mcr") return settleMcrScore(state);
  if (state.ruleset === "classical") return classicalSettlement(state);
  const score = scoreWinner(state);
  if (state.ruleset !== "hongkong" || !score || !state.win) return null;
  const { seat: winner, type, discarder } = state.win;
  const base = fanToPoints(score.fan, { capFan: state.hongKong.fanCap, halfSpicy: state.hongKong.halfSpicy });
  const payers = type === "zimo" ? SEATS.filter((s) => s !== winner) : discarder === null ? [] : [discarder];
  if (payers.length === 0) return null;
  const deltas = [0, 0, 0, 0];
  const points = type === "zimo" ? base : base * 2;
  const payments = payers.map((seat): SettlementPayment => {
    deltas[winner]! += points;
    deltas[seat]! -= points;
    return { seat, points };
  });
  return { ruleset: "hongkong", winner, winnerType: type, fan: score.fan, points: deltas[winner]!, deltas, base, payments };
}

/* Maidi, each Dingdi bet and each dealer retention are worth one step. */
const WENZHOU_STAKE_STEP = 2;

function wenzhouBaseStake(state: WenzhouGameState): number {
  const progression = Math.min(WENZHOU_STAKE_STEP * state.dealerStreak, 8);
  return state.wenzhou.maidiActive ? progression + WENZHOU_STAKE_STEP : progression;
}

/* Soft 1x, Hard 2x, Double-Limit 4x, with the shape or condition that set it. Double-Limit shapes
 * are checked before the self-draw and robbed-gang minimum of Hard. */
export interface WenzhouTier {
  name: "Soft" | "Hard" | "Double-Limit";
  multiplier: 1 | 2 | 4;
  reason: string;
}

const tier = (multiplier: 1 | 2 | 4, reason: string): WenzhouTier =>
  ({ name: multiplier === 4 ? "Double-Limit" : multiplier === 2 ? "Hard" : "Soft", multiplier, reason });

function wenzhouHandTier(state: WenzhouGameState, win: WinRecord): WenzhouTier {
  if (win.heavenly) return tier(4, "Heavenly Hand");
  if (win.earthly) return tier(4, "Earthly Hand");
  const { jokerTile } = state.wenzhou;
  const winner = state.players[win.seat]!;
  const meldsNeeded = 5 - winner.melds.length;
  const counts = Uint8Array.from(winner.concealed);
  if (win.type === "hu" && win.tile !== null) counts[win.tile]!++;

  const eightPairs = winner.melds.length === 0 && !canCompleteWenzhouHand(counts, meldsNeeded, jokerTile) &&
    canCompleteWenzhouEightPairs(counts, jokerTile);
  if (eightPairs) {
    if (!eightPairsUsesPhysicalWildcard(counts, jokerTile)) return tier(4, "Eight Pairs without a joker");
    return win.type === "zimo" ? tier(2, "Eight Pairs, self-drawn") : tier(1, "Eight Pairs with a joker");
  }
  // Single Wait All Melded: five exposed melds and a real single tile waiting on its pair.
  if (
    win.type === "hu" &&
    winner.melds.length === 5 &&
    winner.melds.every((m) => m.exposed) &&
    totalTileCount(winner.concealed) === 1 &&
    winner.concealed[jokerTile] !== 1
  ) {
    return tier(4, "Single Wait All Melded");
  }
  if (isWenzhouAllTriplets(meldsNeeded, winner.melds, counts, jokerTile)) return tier(4, "All Triplets");
  if (win.type === "zimo") return tier(2, "Self-draw");
  if (win.robbingGang) return tier(2, "Robbing the Gang");
  const meldJoker = winner.melds.some((m) => m.tiles.includes(jokerTile));
  return !meldJoker && !usesPhysicalWildcard(counts, meldsNeeded, jokerTile) ? tier(2, "No joker used") : tier(1, "A joker completes the hand");
}

export interface WenzhouSettlement {
  ruleset: "wenzhou";
  /* The dealer-progression stake, plus one step when Maidi is on. */
  stake: number;
  maidi: boolean;
  /* Null after an exhaustive draw. */
  tier: WenzhouTier | null;
  /* The hand's payments; liable San Bei seats replace the ordinary payers. */
  payments: SettlementPayment[];
  sanBeiSeats: Seat[];
  /* Physical jokers each seat held, and what one joker collects from each other seat. */
  caishen: { seat: Seat; jokers: number }[] | null;
  caishenPerJoker: number;
  /* Seats that countered Maidi, each collecting one stake step from a losing dealer. */
  /* Points each counter collects from the dealer; negative when the counter pays the dealer. */
  dingdi: SettlementPayment[];
  deltas: number[];
}

/* The scoring-tier settlement of a finished Wenzhou hand; null without scoring tiers, where a win
 * simply counts once. */
export function wenzhouSettlement(state: GameState): WenzhouSettlement | null {
  if (state.ruleset !== "wenzhou" || !state.wenzhou.rules.scoringTiers) return null;
  if (state.phase !== "won" && state.phase !== "draw-game") return null;
  const { rules, jokerTile } = state.wenzhou;
  const deltas = [0, 0, 0, 0];
  const stake = wenzhouBaseStake(state);
  const win = state.win;
  const handTier = win ? wenzhouHandTier(state, win) : null;

  const payments: SettlementPayment[] = [];
  let sanBeiSeats: Seat[] = [];
  if (win && handTier) {
    const total = (win.type === "zimo" ? 3 : 1) * stake * handTier.multiplier;
    if (win.seat === state.dealer && rules.sanBei) {
      sanBeiSeats = SEATS.filter((s) => s !== state.dealer && state.wenzhou.sanBeiPoints[s]! >= 3);
    }
    const payers = sanBeiSeats.length > 0 ? sanBeiSeats
      : win.type === "zimo" ? SEATS.filter((s) => s !== win.seat) : win.discarder === null ? [] : [win.discarder];
    for (const seat of payers) {
      payments.push({ seat, points: total / payers.length });
      deltas[seat]! -= total / payers.length;
      deltas[win.seat]! += total / payers.length;
    }
  }

  // Each held physical joker, including a claimed winning joker, collects from every other seat;
  // a Double-Limit win doubles it.
  const caishenPerJoker = stake * (handTier?.multiplier === 4 ? 2 : 1);
  const caishen = rules.caishenQian ? SEATS.map((seat) => {
    const player = state.players[seat]!;
    let jokers = player.concealed[jokerTile]! + player.melds.flatMap((m) => m.tiles).filter((t) => t === jokerTile).length;
    if (win?.seat === seat && win.type === "hu" && win.tile === jokerTile) jokers++;
    for (const payer of SEATS) {
      if (payer === seat) continue;
      deltas[seat]! += jokers * caishenPerJoker;
      deltas[payer]! -= jokers * caishenPerJoker;
    }
    return { seat, jokers };
  }) : null;

  // A Dingdi bet is between one counter and the dealer, and whichever of the two wins collects a
  // step. A third seat's win voids it, and so does an exhaustive draw.
  const dingdi = rules.maidiDingdi && win
    ? state.wenzhou.dingdiSeats.flatMap((seat): SettlementPayment[] => {
        if (win.seat === state.dealer) return [{ seat, points: -WENZHOU_STAKE_STEP }];
        return win.seat === seat ? [{ seat, points: WENZHOU_STAKE_STEP }] : [];
      })
    : [];
  for (const { seat, points } of dingdi) {
    deltas[seat]! += points;
    deltas[state.dealer]! -= points;
  }

  return {
    ruleset: "wenzhou", stake, maidi: state.wenzhou.maidiActive === true, tier: handTier,
    payments, sanBeiSeats, caishen, caishenPerJoker, dingdi, deltas,
  };
}

/* The tier a Wenzhou win on `tile` would score, with `player` holding the hand before the winning
 * tile. Heavenly and Earthly Hand are left out, since a later win cannot be either. Null without
 * scoring tiers. */
export function prospectiveWenzhouTier(state: GameState, seat: Seat, player: PlayerState, tile: TileId, selfDrawn: boolean): WenzhouTier | null {
  if (state.ruleset !== "wenzhou" || !state.wenzhou.rules.scoringTiers) return null;
  const concealed = Uint8Array.from(player.concealed);
  if (selfDrawn) concealed[tile]!++;
  const players = state.players.map((p, s) => (s === seat ? { ...player, concealed } : p));
  const won = finishWin({ ...state, players }, seat, selfDrawn ? "zimo" : "hu", tile) as WenzhouGameState;
  return wenzhouHandTier(won, { ...won.win!, heavenly: false, earthly: false });
}

/* The tier of declaring zimo on the current draw, Heavenly and Earthly Hand included. */
export function currentZimoWenzhouTier(state: GameState, seat: Seat): WenzhouTier | null {
  if (state.ruleset !== "wenzhou" || !state.wenzhou.rules.scoringTiers) return null;
  const won = finishWin(state, seat, "zimo", state.lastDraw) as WenzhouGameState;
  return wenzhouHandTier(won, won.win!);
}

function wenzhouScoreDeltas(state: WenzhouGameState): number[] {
  return wenzhouSettlement(state)?.deltas ?? SEATS.map((seat) => (state.win?.seat === seat ? 1 : 0));
}

function scoreDeltas(state: GameState): number[] {
  if (state.ruleset === "wenzhou") return wenzhouScoreDeltas(state);
  return settleScore(state)?.deltas ?? [0, 0, 0, 0];
}

/* MCR passes the deal every hand. Elsewhere a dealer win or a draw keeps it, except that under
 * Wenzhou scoring tiers a draw with any gang passes it, and a classical East's ninth consecutive win
 * passes it. */
function nextDealer(state: GameState): Seat {
  const passes =
    state.ruleset === "mcr" ||
    isDealerNinthWin(state) ||
    (state.win !== null && state.win.seat !== state.dealer) ||
    (state.phase === "draw-game" &&
      state.ruleset === "wenzhou" &&
      state.wenzhou.rules.scoringTiers &&
      state.players.some((p) => p.melds.some((m) => m.kind === "gang")));
  return passes ? nextSeat(state.dealer) : state.dealer;
}

/* East's consecutive wins: a drawn hand neither counts nor resets them; a new dealer starts at 0. */
function nextDealerWins(state: GameState, dealerChanged: boolean): number {
  if (state.ruleset !== "classical" || dealerChanged) return 0;
  return state.classical.dealerWins + (state.win ? 1 : 0);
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
    ...(state.ruleset === "classical" ? { classicalLimit: state.classical.limit, dealerWins: nextDealerWins(state, dealerChanged) } : {}),
  };
}
