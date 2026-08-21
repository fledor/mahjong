import { describe, expect, it } from "vitest";
import { decomposeStandardHand, isStandardWinningHand, Meld } from "./decomposition.js";
import { parseHand, tileToString } from "./tiles.js";

function describeDecomposition(melds: Meld[]): string[] {
  return melds
    .map((meld) => {
      const name = tileToString(meld.tile);
      if (meld.type === "chi") return `chi(${name})`;
      if (meld.type === "peng") return `peng(${name})`;
      return `pair(${name})`;
    })
    .sort();
}

describe("decomposeStandardHand", () => {
  it("finds a simple all-peng hand", () => {
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o 9o 9o");
    const results = decomposeStandardHand(hand);
    expect(results).toHaveLength(1);
    expect(describeDecomposition(results[0]!)).toEqual(
      ["pair(9o)", "peng(1w)", "peng(2t)", "peng(5o)", "peng(dong)"].sort(),
    );
  });

  it("finds a simple all-chi hand", () => {
    const hand = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o dong dong");
    const results = decomposeStandardHand(hand);
    expect(results).toHaveLength(1);
    expect(describeDecomposition(results[0]!)).toEqual(
      ["chi(1w)", "chi(2o)", "chi(4t)", "chi(7o)", "pair(dong)"].sort(),
    );
  });

  it("finds every valid split for an ambiguous shape", () => {
    // 333444555 in one suit is either three pengs or three chis (345 x3).
    // Trimmed to a legal 14-tile hand: the ambiguous block + a peng + a pair.
    const ambiguous = parseHand(
      "3w 3w 3w 4w 4w 4w 5w 5w 5w dong dong dong bei bei",
    );
    expect(isStandardWinningHand(ambiguous)).toBe(true);
    const results = decomposeStandardHand(ambiguous);
    const shapes = results.map(describeDecomposition);
    expect(shapes).toContainEqual(
      ["peng(3w)", "peng(4w)", "peng(5w)", "peng(dong)", "pair(bei)"].sort(),
    );
    expect(shapes).toContainEqual(
      ["chi(3w)", "chi(3w)", "chi(3w)", "peng(dong)", "pair(bei)"].sort(),
    );
  });

  it("rejects a hand with no valid grouping", () => {
    const hand = parseHand("1w 2w 4w 5w 7w 8o 9o dong nan xi bei zhong fa bai");
    expect(isStandardWinningHand(hand)).toBe(false);
    expect(decomposeStandardHand(hand)).toHaveLength(0);
  });

  it("never lets a chi cross a suit boundary", () => {
    // 8w 9w 1t would be a bogus "chi" if the boundary check were wrong.
    const hand = parseHand("8w 9w 1t 1w 1w 1w 2t 2t 2t dong dong dong nan nan");
    expect(isStandardWinningHand(hand)).toBe(false);
  });

  it("rejects a hand with the wrong tile count, even if partially groupable", () => {
    // 2 chis + a pair is a fully-consumed *partial* grouping (8 tiles) —
    // decomposeStandardHand alone can't tell that from a complete 14-tile win.
    const tooFew = parseHand("1w 2w 3w 4t 5t 6t dong dong");
    expect(decomposeStandardHand(tooFew)).not.toHaveLength(0);
    expect(isStandardWinningHand(tooFew)).toBe(false);
  });
});
