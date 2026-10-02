import { describe, expect, it } from "vitest";
import { parseHand, parseTile } from "./tiles.js";
import { bestDiscard, timeoutAction } from "./bot.js";
import { SIMPLIFIED_WENZHOU_RULES, applyAction, type GameState, type PlayerState } from "./index.js";
import { empty, makeState } from "./test-fixtures.js";

function player(concealed: string, melds: PlayerState["melds"] = []): PlayerState {
  return { concealed: parseHand(concealed), melds, discards: [], flowers: [] };
}

describe("bestDiscard", () => {
  it("discards an isolated tile rather than breaking a meld or pair", () => {
    const p = player("1w 1w 1w 2w 3w 4w 5w 6w 7w dong dong 9o 9o 1t");
    expect(bestDiscard(p)).toBe(parseTile("1t"));
  });

  it("accounts for already-exposed melds", () => {
    const p = player("2w 3w 4w 5w 6w 7w dong dong 9o 9o 1o", [
      { kind: "peng", tiles: [0, 0, 0], exposed: true },
    ]);
    expect(bestDiscard(p)).toBe(parseTile("1o"));
  });

  it("returns null for an empty hand", () => {
    expect(bestDiscard(player(""))).toBeNull();
  });

  it("Wenzhou: on a shanten tie, never discards the wildcard, even at the lowest tile index", () => {
    const joker = parseTile("2w");
    const p = player("1t 1t 1t dong dong dong zhong zhong zhong fa fa fa nan nan 9o 9o 2w");
    expect(bestDiscard(p, "wenzhou", joker)).not.toBe(joker);
  });

  it("Wenzhou: still discards a genuinely useless wildcard when no tie exists", () => {
    const joker = parseTile("9o");
    const p = player("1t 1t 1t dong dong dong zhong zhong zhong fa fa fa nan nan 5o 6t 9o");
    expect(bestDiscard(p, "wenzhou", joker)).toBe(parseTile("6t"));
  });

  it("restricts candidates to legalTiles when given, even over a lower-shanten tile", () => {
    const p = player("1w 1w 1w 2w 3w 4w 5w 6w 7w dong dong 9o 9o 1t");
    expect(bestDiscard(p, "hongkong", null, [parseTile("dong")])).toBe(parseTile("dong"));
  });

  it("returns null when legalTiles excludes every held tile", () => {
    const p = player("1w 2w 3w");
    expect(bestDiscard(p, "hongkong", null, [])).toBeNull();
  });
});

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
