import { describe, expect, it } from "vitest";
import { calculateShanten } from "./shanten.js";
import { parseHand } from "./tiles.js";

describe("calculateShanten", () => {
  it("is tenpai on a tanki (single-tile pair) wait: 4 melds + 1 floating tile", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 2t 3t 5o");
    expect(calculateShanten(hand)).toBe(0);
  });

  it("is tenpai with 3 melds + a pair + a two-sided proto-run", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong 4t 5t");
    expect(calculateShanten(hand)).toBe(0);
  });

  it("is 1-shanten with 3 melds + a pair + two unrelated isolated tiles", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong 1t 9o");
    expect(calculateShanten(hand)).toBe(1);
  });

  it("is 1-shanten for the classic '5 blocks, no pair yet' shape", () => {
    // 3 melds + 2 proto-runs, no pair: 1-shanten, not 2 — completing one
    // proto-run and discarding the other's leftover reaches tanki tenpai.
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 2o 3o 5t 6t");
    expect(calculateShanten(hand)).toBe(1);
  });

  it("gets strictly better as a hand approaches completion", () => {
    const farFromComplete = parseHand(
      "1w 4w 7w dong nan xi bei zhong fa bai 1t 5t 9o",
    );
    const closer = parseHand("1w 2w 3w 4w 5w 6w dong dong 1t 5t 9o 2o 4o");
    expect(calculateShanten(farFromComplete)).toBeGreaterThan(calculateShanten(closer));
  });

  it("is tenpai for a seven-pairs shape (6 pairs + 1 floating tile)", () => {
    const hand = parseHand("1w 1w 3w 3w 5w 5w 7t 7t 9t 9t dong dong zhong");
    expect(calculateShanten(hand)).toBe(0);
  });

  it("is tenpai for the thirteen-orphans 13-way wait (one of each, no duplicate)", () => {
    const hand = parseHand(
      "1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa bai",
    );
    expect(calculateShanten(hand)).toBe(0);
  });

  it("is tenpai for thirteen orphans with one duplicated pair", () => {
    const hand = parseHand(
      "1w 1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa",
    );
    expect(calculateShanten(hand)).toBe(0);
  });

  describe("oracle cases (MahjongRepository/mahjong)", () => {
    // Expected values from the `mahjong` library's shanten calculator.
    const cases: [string, number][] = [
      ["6w 6w 7w 7w 4t 4t 9t 9t 2o 2o 4o xi xi", 0],
      ["1w 1w 5w 5w 9t 9t xi xi zhong zhong fa fa bai", 0],
      ["5w 5w 1t 1t 3t 3t 3o 3o nan nan xi bei zhong", 1],
      ["2w 2w 3w 6w 6w 7w 8w 9w 5t 6t 7t 9t dong", 2],
      ["3w 6w 7w 7w 8w 5t 8t 4o 5o 5o 7o 7o xi", 3],
      ["1w 5w 8w 8w 2t 8t 9t 4o 7o 7o dong xi bai", 4],
      ["1w 2w 1t 2t 4t 6t 6t 9t 4o 9o dong nan fa", 5],
      ["5w 6w 9w 2t 4t 5t 8t 2o 8o dong bei zhong bai", 6],
    ];

    it.each(cases)("hand %s => shanten %d", (tokens, expected) => {
      expect(calculateShanten(parseHand(tokens))).toBe(expected);
    });
  });
});
