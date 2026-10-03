import { describe, expect, it } from "vitest";
import { parseHand, parseTile } from "./tiles.js";
import { autoAction, timeoutAction } from "./bot.js";
import { chooseRanked } from "./bot-support.js";
import { SIMPLIFIED_WENZHOU_RULES, applyAction, type GameState } from "./index.js";
import { empty, makeState } from "./test-fixtures.js";

describe("timeoutAction", () => {
  const discard = (state: GameState, tile: string) => applyAction(state, 0, { type: "discard", tile: parseTile(tile) });

  it("passes a claim other than hu", () => {
    const open = discard(makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5t"),
      parseHand("5w 5w 2t 3t 4t 6t 7t 8t 9t 1o 2o 3o dong"),
      empty(),
      empty(),
    ], { phase: "discard" }), "5w");
    expect(timeoutAction(open, 1)).toEqual({ type: "pass" });
  });

  it("takes an available hu", () => {
    const open = discard(makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5t"),
      parseHand("1t 1t 1t 2t 3t 4t 5t 6t 7t 8t 8t 8t 5w"),
      empty(),
      empty(),
    ], { phase: "discard" }), "5w");
    expect(timeoutAction(open, 1)).toEqual({ type: "claim", meld: [parseTile("5w")] });
  });

  it("skips Maidi and Dingdi", () => {
    const rules = { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true, maidiDingdi: true };
    const state = makeState([empty(), empty(), empty(), empty()], { phase: "maidi", ruleset: "wenzhou", wenzhou: { rules } });
    expect(timeoutAction(state, 0)).toEqual({ type: "skip-maidi" });
    const dingdi = makeState([empty(), empty(), empty(), empty()], { phase: "maidi", ruleset: "wenzhou", wenzhou: { rules, maidiActive: true, dingdiPending: [1, 2, 3] } });
    expect(timeoutAction(dingdi, 2)).toEqual({ type: "skip-dingdi" });
  });

  it("discards rather than declaring a gang", () => {
    const state = makeState([parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 9w dong xi"), empty(), empty(), empty()], {
      phase: "discard", drewThisTurn: true,
    });
    expect(timeoutAction(state, 0).type).toBe("discard");
  });
});


describe("bot levels", () => {
  const ready = () => makeState([parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 2t 3t 5t 5t 9o"), empty(), empty(), empty()], {
    phase: "discard", drewThisTurn: true, wallIndex: 60, hongKong: { minFan: 3 },
  });

  it("plays the best discard on hard even when the random source asks for a mistake", () => {
    expect(autoAction(ready(), 0, { level: "hard", rng: () => 0 })).toEqual({ type: "discard", tile: parseTile("9o") });
  });

  it("makes a mistake on easy when the random source asks for one", () => {
    const action = autoAction(ready(), 0, { level: "easy", rng: () => 0 });
    expect(action.type).toBe("discard");
    expect(action).not.toEqual({ type: "discard", tile: parseTile("9o") });
  });

  it("plays the best discard on easy when the random source avoids mistakes", () => {
    expect(autoAction(ready(), 0, { level: "easy", rng: () => 0.99 })).toEqual({ type: "discard", tile: parseTile("9o") });
  });
});

describe("chooseRanked", () => {
  const ranked = [{ value: 1 }, { value: 5 }, { value: 3 }, { value: 2 }];
  const noise = { mistakeRate: 0.5, mistakeDepth: 2, claimMissRate: 0 };

  it("returns the best entry without a mistake", () => {
    expect(chooseRanked(ranked, noise, () => 0.9)).toEqual({ value: 5 });
  });

  it("picks among the next best entries on a mistake", () => {
    expect(chooseRanked(ranked, noise, () => 0)).toEqual({ value: 3 });
    expect(chooseRanked(ranked, noise, (() => { const draws = [0, 0.99]; return () => draws.shift()!; })())).toEqual({ value: 2 });
  });

  it("returns null for an empty list", () => {
    expect(chooseRanked([], noise, () => 0)).toBeNull();
  });
});
