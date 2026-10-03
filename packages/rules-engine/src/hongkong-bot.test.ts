import { describe, expect, it } from "vitest";
import { applyAction, getLegalActions } from "./actions.js";
import { DEFAULT_HONGKONG_STYLE, DISCARD_FEATURES, HONGKONG_LEVEL_STYLES, bestHongKongDiscard, hongKongClaim, rankHongKongDiscards } from "./hongkong-bot.js";
import { EXPERT_SCALES, EXPERT_WEIGHTS } from "./hongkong-expert-weights.js";
import { empty, makeState } from "./test-fixtures.js";
import { parseHand, parseTile } from "./tiles.js";

describe("bestHongKongDiscard", () => {
  it("keeps a ready hand and discards the tile that fits no meld", () => {
    const state = makeState([parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 2t 3t 5t 5t 9o"), empty(), empty(), empty()], {
      phase: "discard", drewThisTurn: true, hongKong: { minFan: 3 },
    });
    expect(bestHongKongDiscard(state, 0, [parseTile("9o"), parseTile("2w"), parseTile("5t")])).toBe(parseTile("9o"));
  });

  it("discards a lone dragon last when its pair would give fan", () => {
    const state = makeState([parseHand("1w 2w 3w 4w 5w 6w 7t 8t zhong zhong 3o 6o 9o 1t"), empty(), empty(), empty()], {
      phase: "discard", drewThisTurn: true, hongKong: { minFan: 1 },
    });
    expect(bestHongKongDiscard(state, 0, Array.from({ length: 34 }, (_, tile) => tile))).not.toBe(parseTile("zhong"));
  });

  it("builds toward a one-suit hand from the opening deal", () => {
    const state = makeState([parseHand("1w 2w 3w 4w 5w 6w 8w 8w 9w 2t 7t 3o dong nan"), empty(), empty(), empty()], {
      phase: "discard", drewThisTurn: true, wallIndex: 60, hongKong: { minFan: 3 },
    });
    const discard = bestHongKongDiscard(state, 0, Array.from({ length: 34 }, (_, tile) => tile))!;
    expect([parseTile("2t"), parseTile("7t"), parseTile("3o"), parseTile("dong"), parseTile("nan")]).toContain(discard);
  });

  it("returns null outside Hong Kong", () => {
    const state = makeState([parseHand("1w 2w 3w"), empty(), empty(), empty()], { ruleset: "mcr" });
    expect(bestHongKongDiscard(state, 0, [parseTile("1w")])).toBeNull();
  });
});

describe("hongKongClaim", () => {
  function chiOffer(minFan: number, exposedPeng: boolean) {
    const base = makeState([
      parseHand(exposedPeng ? "3o 1w 1w 6o 6o 8o 8o 9w 9w dong dong nan nan 7t" : "4t 1w 1w 2o 2o 4o 4o 6o 6o dong dong nan nan 7t"),
      exposedPeng ? parseHand("1w 2w 3w 5t 5t 7t 8t 2o 4o 9o") : parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 3t 5t 1o 9o"),
      empty(),
      empty(),
    ], { phase: "discard", wallIndex: 90, hongKong: { minFan } });
    if (exposedPeng) base.players[1]!.melds = [{ kind: "peng", tiles: [parseTile("bei"), parseTile("bei"), parseTile("bei")], exposed: true }];
    const open = applyAction(base, 0, { type: "discard", tile: parseTile(exposedPeng ? "3o" : "4t") });
    const claims = getLegalActions(open, 1).filter((action) => action.type === "claim");
    return { open, claims };
  }

  it("claims a chi that makes an opened hand ready when speed is all that matters", () => {
    const { open, claims } = chiOffer(0, true);
    expect(claims.length).toBeGreaterThan(0);
    expect(hongKongClaim(open, 1, claims, { ...DEFAULT_HONGKONG_STYLE, payoffGrowth: 1 })).not.toBeNull();
  });

  it("passes a claim that spends the concealment a minimum-fan hand relies on", () => {
    const { open, claims } = chiOffer(3, false);
    expect(claims.length).toBeGreaterThan(0);
    expect(hongKongClaim(open, 1, claims)).toBeNull();
  });
});

describe("expert discard model", () => {
  it("has finite weights and positive scales for every feature", () => {
    expect(EXPERT_WEIGHTS).toHaveLength(DISCARD_FEATURES.length);
    expect(EXPERT_SCALES).toHaveLength(DISCARD_FEATURES.length);
    expect(EXPERT_WEIGHTS.every(Number.isFinite)).toBe(true);
    expect(EXPERT_SCALES.every((scale) => Number.isFinite(scale) && scale > 0)).toBe(true);
  });

  it("chooses among the plan evaluation's six leading discards", () => {
    const state = makeState([parseHand("1w 2w 3w 4w 5w 6w 7w 9w 9w 2t 7t 3o dong nan"), empty(), empty(), empty()], {
      phase: "discard", drewThisTurn: true, wallIndex: 60, hongKong: { minFan: 3 },
    });
    const all = Array.from({ length: 34 }, (_, tile) => tile);
    const leading = rankHongKongDiscards(state, 0, all, HONGKONG_LEVEL_STYLES.hard)
      .sort((a, b) => b.value - a.value).slice(0, 6).map((entry) => entry.tile);
    expect(leading).toContain(bestHongKongDiscard(state, 0, all, HONGKONG_LEVEL_STYLES.expert)!);
  });
});
