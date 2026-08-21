import { describe, expect, it } from "vitest";
import { decomposeStandardHand, isStandardWinningHand, Meld } from "./decomposition.js";
import { parseHand, tileToString } from "./tiles.js";

function describeDecomposition(melds: Meld[]): string[] {
  return melds
    .map((meld) => {
      const name = tileToString(meld.tile);
      if (meld.type === "chow") return `chow(${name})`;
      if (meld.type === "pung") return `pung(${name})`;
      return `pair(${name})`;
    })
    .sort();
}

describe("decomposeStandardHand", () => {
  it("finds a simple all-pung hand", () => {
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o 9o 9o");
    const results = decomposeStandardHand(hand);
    expect(results).toHaveLength(1);
    expect(describeDecomposition(results[0]!)).toEqual(
      ["pair(9o)", "pung(1w)", "pung(2t)", "pung(5o)", "pung(dong)"].sort(),
    );
  });

  it("finds a simple all-chow hand", () => {
    const hand = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o dong dong");
    const results = decomposeStandardHand(hand);
    expect(results).toHaveLength(1);
    expect(describeDecomposition(results[0]!)).toEqual(
      ["chow(1w)", "chow(2o)", "chow(4t)", "chow(7o)", "pair(dong)"].sort(),
    );
  });

  it("finds every valid split for an ambiguous shape", () => {
    const ambiguous = parseHand(
      "3w 3w 3w 4w 4w 4w 5w 5w 5w dong dong dong bei bei",
    );
    expect(isStandardWinningHand(ambiguous)).toBe(true);
    const results = decomposeStandardHand(ambiguous);
    const shapes = results.map(describeDecomposition);
    expect(shapes).toContainEqual(
      ["pung(3w)", "pung(4w)", "pung(5w)", "pung(dong)", "pair(bei)"].sort(),
    );
    expect(shapes).toContainEqual(
      ["chow(3w)", "chow(3w)", "chow(3w)", "pung(dong)", "pair(bei)"].sort(),
    );
  });

  it("rejects a hand with no valid grouping", () => {
    const hand = parseHand("1w 2w 4w 5w 7w 8o 9o dong nan xi bei zhong fa bai");
    expect(isStandardWinningHand(hand)).toBe(false);
    expect(decomposeStandardHand(hand)).toHaveLength(0);
  });

  it("never lets a chow cross a suit boundary", () => {
    const hand = parseHand("8w 9w 1t 1w 1w 1w 2t 2t 2t dong dong dong nan nan");
    expect(isStandardWinningHand(hand)).toBe(false);
  });

  it("rejects a hand with the wrong tile count, even if partially groupable", () => {
    const tooFew = parseHand("1w 2w 3w 4t 5t 6t dong dong");
    expect(decomposeStandardHand(tooFew)).not.toHaveLength(0);
    expect(isStandardWinningHand(tooFew)).toBe(false);
  });
});
