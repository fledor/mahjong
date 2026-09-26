import { scoreMcrHand } from "./mcr-scoring.js";
import { seatWindOf, SEATS, type GameState, type PlayerState, type Seat, type SettlementPayment } from "./game.js";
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
  if (state.ruleset !== "mcr" || state.phase !== "won" || state.winner === null) return null;
  return prospectiveMcrScore(state, state.winner, state.players[state.winner]!, state.winnerType === "zimo", state.winningTile, state.robbingGang, state.winnerType === "hu");
}

export interface McrSettlement {
  ruleset: "mcr";
  fan?: never;
  winner: Seat;
  winnerType: "hu" | "zimo";
  points: number;
  deltas: number[];
  base: number;
  payments: SettlementPayment[];
}

export function settleMcrScore(state: GameState): McrSettlement | null {
  const score = scoreMcrWinner(state);
  if (!score?.canWin || state.winner === null || state.winnerType === null) return null;
  if (state.winnerType === "hu" && state.discarderSeat === null) return null;
  const deltas = [0, 0, 0, 0];
  const payments: SettlementPayment[] = [];
  for (const seat of SEATS) {
    if (seat === state.winner) continue;
    const points = 8 + (state.winnerType === "zimo" || seat === state.discarderSeat ? score.totalPoints : 0);
    deltas[seat] = -points;
    deltas[state.winner]! += points;
    payments.push({ seat, points, dealerDoubled: false });
  }
  return { ruleset: "mcr", winner: state.winner, winnerType: state.winnerType, base: score.totalPoints, points: deltas[state.winner]!, deltas, payments };
}
