import { scoreClassicalHands, type ClassicalHandScore } from "./classical-scoring.js";
import { SEATS, type GameState, type Seat } from "./state.js";

export interface ClassicalPayment {
  from: Seat;
  to: Seat;
  points: number;
}

export interface ClassicalSettlement {
  ruleset: "classical";
  winner: Seat;
  /* Indexed by seat. */
  hands: ClassicalHandScore[];
  /* The losers' payments to the winner first, then those between losers. */
  payments: ClassicalPayment[];
  deltas: number[];
}

/* The winner collects its total from each loser, then each pair of losers settles the difference
 * between their totals. Every payment involving East is doubled. */
export function settleClassicalTotals(totals: readonly number[], winner: Seat, dealer: Seat): { payments: ClassicalPayment[]; deltas: number[] } {
  const rate = (a: Seat, b: Seat) => (a === dealer || b === dealer ? 2 : 1);
  const payments: ClassicalPayment[] = [];
  const losers = SEATS.filter((seat) => seat !== winner);
  for (const loser of losers) payments.push({ from: loser, to: winner, points: totals[winner]! * rate(loser, winner) });
  for (const [i, a] of losers.entries()) {
    for (const b of losers.slice(i + 1)) {
      const difference = totals[a]! - totals[b]!;
      if (difference === 0) continue;
      const [from, to] = difference > 0 ? [b, a] : [a, b];
      payments.push({ from, to, points: Math.abs(difference) * rate(a, b) });
    }
  }
  const deltas = [0, 0, 0, 0];
  for (const { from, to, points } of payments) {
    deltas[from]! -= points;
    deltas[to]! += points;
  }
  return { payments, deltas };
}

/* A won classical hand's settlement; a drawn hand settles nothing. */
export function classicalSettlement(state: GameState): ClassicalSettlement | null {
  const hands = scoreClassicalHands(state);
  if (state.ruleset !== "classical" || !hands || !state.win) return null;
  const winner = state.win.seat;
  const { payments, deltas } = settleClassicalTotals(hands.map((h) => h.total), winner, state.dealer);
  return { ruleset: "classical", winner, hands, payments, deltas };
}
