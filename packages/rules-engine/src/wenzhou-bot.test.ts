import { describe, expect, it } from "vitest";
import { autoAction } from "./bot.js";
import { applyAction, getLegalActions } from "./actions.js";
import { CANONICAL_WENZHOU_RULES, SIMPLIFIED_WENZHOU_RULES } from "./state.js";
import { bestWenzhouDiscard, wenzhouClaim } from "./wenzhou-bot.js";
import { createGame } from "./setup.js";
import { empty, makeState } from "./test-fixtures.js";
import { parseHand, parseTile } from "./tiles.js";

const ALL_TILES = Array.from({ length: 34 }, (_, tile) => tile);

describe("bestWenzhouDiscard", () => {
  it("keeps the joker while discarding a stray tile", () => {
    const joker = parseTile("9o");
    const state = makeState([parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 2t 3t 4t 8t 9o dong 5o"), empty(), empty(), empty()], {
      ruleset: "wenzhou", phase: "discard", drewThisTurn: true, wallIndex: 40, wenzhou: { jokerTile: joker, rules: CANONICAL_WENZHOU_RULES },
    });
    const discard = bestWenzhouDiscard(state, 0, ALL_TILES);
    expect(discard).not.toBe(joker);
    expect([parseTile("dong"), parseTile("5o"), parseTile("8t"), parseTile("4t")]).toContain(discard);
  });

  it("returns null outside Wenzhou", () => {
    const state = makeState([parseHand("1w 2w 3w"), empty(), empty(), empty()], { ruleset: "mcr" });
    expect(bestWenzhouDiscard(state, 0, [parseTile("1w")])).toBeNull();
  });
});

describe("wenzhouClaim", () => {
  it("pengs a pair that completes a meld and leaves the hand ready", () => {
    const base = makeState([
      parseHand("5w 1t 1t 4t 4t 9t 9t 9w 9w 2o 2o 4o 4o 6o 6o nan nan"),
      parseHand("5w 5w 1w 2w 3w 4w 5t 6t 7t 1o 2o 3o 7o 8o dong dong"),
      empty(),
      empty(),
    ], { ruleset: "wenzhou", phase: "discard", wallIndex: 40, wenzhou: { jokerTile: parseTile("bei"), rules: SIMPLIFIED_WENZHOU_RULES } });
    const open = applyAction(base, 0, { type: "discard", tile: parseTile("5w") });
    const claims = getLegalActions(open, 1).filter((action) => action.type === "claim");
    expect(wenzhouClaim(open, 1, claims, "peng")).not.toBeNull();
  });
});

describe("stake decisions", () => {
  const state = createGame({ ruleset: "wenzhou", seed: 5, wenzhouRules: { ...CANONICAL_WENZHOU_RULES } });

  it("raises Maidi only when the dealt hand is likely enough to finish", () => {
    expect(state.phase).toBe("maidi");
    expect(autoAction(state, state.dealer, { wenzhouStyle: { stakeThreshold: 0 } })).toEqual({ type: "maidi" });
    expect(autoAction(state, state.dealer, { wenzhouStyle: { stakeThreshold: 2 } })).toEqual({ type: "skip-maidi" });
  });

  it("counters with Dingdi only against a hand it expects to finish", () => {
    const raised = applyAction(state, state.dealer, { type: "maidi" });
    if (raised.phase !== "maidi" || raised.ruleset !== "wenzhou") throw new Error("expected the Dingdi phase");
    const counter = raised.wenzhou.dingdiPending[0]!;
    expect(autoAction(raised, counter, { wenzhouStyle: { counterThreshold: 0 } })).toEqual({ type: "dingdi" });
    expect(autoAction(raised, counter, { wenzhouStyle: { counterThreshold: 2 } })).toEqual({ type: "skip-dingdi" });
  });
});
