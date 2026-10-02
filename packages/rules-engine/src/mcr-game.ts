import { scoreMcrHand } from "./mcr-scoring.js";
import { seatWindOf, SEATS, type GameState, type PlayerState, type Seat } from "./state.js";
import type { SettlementPayment } from "./settlement.js";
import type { McrScore } from "./mcr-types.js";
import type { TileId } from "./tiles.js";

export function publicCopies(state: GameState, tile: TileId): number {
  return state.players.reduce((sum, player) => sum
    + player.discards.filter(value => value === tile).length
    + player.melds.filter(meld => meld.exposed).flatMap(meld => meld.tiles).filter(value => value === tile).length, 0);
}

export function prospectiveMcrScore(
  state: GameState, seat: Seat, player: PlayerState, selfDrawn: boolean,
  winningTile: TileId | null, robbingGang = false, incomingAlreadyPublic = false,
): McrScore | null {
  if (winningTile === null) return null;
  const concealed = Uint8Array.from(player.concealed);
  if (!selfDrawn) concealed[winningTile]!++;
  return scoreMcrHand({ concealed, melds: player.melds, context: {
    winningTile, selfDrawn, flowers: player.flowers,
    seatWind: seatWindOf(seat, state.dealer), prevalentWind: state.prevalentWind,
    lastTile: publicCopies(state, winningTile) - (incomingAlreadyPublic && !robbingGang ? 1 : 0) === 3,
    lastDraw: state.wallExhausted,
    replacementWin: selfDrawn && state.drawProvenance === "gang",
    robbingGang,
  } });
}

export function scoreMcrWinner(state: GameState): McrScore | null {
  const { win } = state;
  if (state.ruleset !== "mcr" || !win) return null;
  return prospectiveMcrScore(state, win.seat, state.players[win.seat]!, win.type === "zimo", win.tile, win.robbingGang, win.type === "hu");
}

export interface McrSettlement {
  ruleset: "mcr";
  winner: Seat;
  winnerType: "hu" | "zimo";
  points: number;
  deltas: number[];
  base: number;
  payments: SettlementPayment[];
}

/* Every opponent pays eight; the hand value is paid by the discarder, or by everyone on a
 * self-draw. */
export function settleMcrScore(state: GameState): McrSettlement | null {
  const score = scoreMcrWinner(state);
  const { win } = state;
  if (!score?.canWin || !win || (win.type === "hu" && win.discarder === null)) return null;
  const deltas = [0, 0, 0, 0];
  const payments: SettlementPayment[] = [];
  for (const seat of SEATS) {
    if (seat === win.seat) continue;
    const points = 8 + (win.type === "zimo" || seat === win.discarder ? score.totalPoints : 0);
    deltas[seat] = -points;
    deltas[win.seat]! += points;
    payments.push({ seat, points, dealerDoubled: false });
  }
  return { ruleset: "mcr", winner: win.seat, winnerType: win.type, base: score.totalPoints, points: deltas[win.seat]!, deltas, payments };
}
