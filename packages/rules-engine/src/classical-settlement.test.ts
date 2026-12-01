import { describe, expect, it } from "vitest";
import { classicalSettlement, settleClassicalTotals } from "./classical-settlement.js";
import { currentWaits } from "./hints.js";
import { redactGameStateFor } from "./redact.js";
import { nextHandConfig, settleScore } from "./settlement.js";
import type { GameState, Seat } from "./state.js";
import { empty, makeState, type Fixture } from "./test-fixtures.js";
import { parseHand, parseTile } from "./tiles.js";

const SINGLE_5W = "1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o 5w";

/* Seat 1 holds a single wait on 5w (96 on a discard win), seat 2 a concealed red dragon peng (16). */
function wonBy(seat: Seat, opts: Fixture = {}): GameState {
  const hands = [empty(), empty(), parseHand("zhong zhong zhong"), empty()];
  hands[seat] = parseHand(SINGLE_5W);
  const discarder = seat === 0 ? 3 : 0;
  return makeState(hands, { ruleset: "classical", phase: "won", win: { seat, type: "hu", tile: parseTile("5w"), discarder }, ...opts });
}

describe("classical payments", () => {
  it("settles the spec's example: North wins 52, East 18, West 70, South 50", () => {
    // Seats from East: East 0, South 1, West 2, North 3.
    expect(settleClassicalTotals([18, 50, 70, 52], 3, 0).deltas).toEqual([-272, -8, 72, 208]);
  });

  it("doubles everything East pays or receives, between losers too", () => {
    const { payments, deltas } = settleClassicalTotals([40, 10, 0, 0], 0, 0);
    expect(deltas).toEqual([240, -60, -90, -90]);
    expect(payments).toContainEqual({ from: 2, to: 1, points: 10 });
  });

  it("creates no payment between losers with equal totals", () => {
    const { payments } = settleClassicalTotals([0, 500, 0, 0], 1, 0);
    expect(payments).toEqual([
      { from: 0, to: 1, points: 1000 },
      { from: 2, to: 1, points: 500 },
      { from: 3, to: 1, points: 500 },
    ]);
  });

  it("settles a won hand from every seat's score", () => {
    const settlement = classicalSettlement(wonBy(1))!;
    expect(settlement.hands.map((h) => h.total)).toEqual([0, 96, 16, 0]);
    expect(settlement.deltas).toEqual([-224, 384, -48, -112]);
    expect(settleScore(wonBy(1))).toEqual(settlement);
  });

  it("settles nothing after a drawn hand", () => {
    expect(classicalSettlement(makeState([empty(), empty(), empty(), empty()], { ruleset: "classical", phase: "draw-game" }))).toBeNull();
  });
});

describe("classical dealer progression", () => {
  const next = (state: GameState) => nextHandConfig(state);

  it("keeps the deal after an East win and counts the win", () => {
    expect(next(wonBy(0, { classical: { dealerWins: 2 } }))).toMatchObject({ dealer: 0, dealerWins: 3 });
  });

  it("keeps the deal and the count after a drawn hand", () => {
    const draw = makeState([empty(), empty(), empty(), empty()], { ruleset: "classical", phase: "draw-game", classical: { dealerWins: 3 } });
    expect(next(draw)).toMatchObject({ dealer: 0, dealerWins: 3 });
  });

  it("passes the deal after another seat's win and resets the count", () => {
    expect(next(wonBy(1, { classical: { dealerWins: 5 } }))).toMatchObject({ dealer: 1, dealerWins: 0 });
  });

  it("scores East's ninth consecutive win as a limit and passes the deal", () => {
    const ninth = wonBy(0, { classical: { dealerWins: 8 } });
    expect(classicalSettlement(ninth)!.hands[0]).toMatchObject({ limitHand: "Nine Successive Wins", total: 500 });
    expect(next(ninth)).toMatchObject({ dealer: 1, dealerWins: 0 });
  });

  it("carries the limit and the scores into the next hand", () => {
    const config = next(wonBy(1, { classical: { limit: 300 } }));
    expect(config.classicalLimit).toBe(300);
    expect(config.scores).toEqual([-224, 384, -48, -112]);
  });
});

describe("classical hand reveal and hints", () => {
  it("reveals every hand after a win, and hides them during play", () => {
    const won = redactGameStateFor(wonBy(1), 0);
    expect(won.players[2]!.concealed).toEqual(parseHand("zhong zhong zhong"));
    const playing = redactGameStateFor({ ...wonBy(1), phase: "discard", win: null }, 0);
    expect(playing.players[2]!.concealed[parseTile("zhong")]).toBe(0);
  });

  it("gives completion hints with the discard and self-draw totals", () => {
    const state = makeState([parseHand(SINGLE_5W), empty(), empty(), empty()], { ruleset: "classical", phase: "draw" });
    const [wait] = currentWaits(state, 0);
    expect(wait).toMatchObject({ tile: parseTile("5w"), classical: { discardTotal: 96, selfDrawTotal: 104 } });
  });
});
