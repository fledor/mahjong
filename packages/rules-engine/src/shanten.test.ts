import { describe, expect, it } from "vitest";
import { calculateShanten, calculateShapedShanten, calculateWenzhouShanten } from "./shanten.js";
import { canStartChi, isSuited, parseHand, parseTile, rankOf } from "./tiles.js";

/* The plain recursive search the cached per-suit one replaced; kept as an oracle. */
function referenceStandardShanten(counts: Uint8Array, targetMelds: number): number {
  const shapes = { sequences: true, triplets: true };
  let best = Infinity;

  function formula(melds: number, partials: number, hasPair: boolean): number {
    const usefulPartials = Math.min(partials, targetMelds - melds);
    return 2 * targetMelds - 2 * melds - usefulPartials - (hasPair ? 1 : 0);
  }

  function search(melds: number, partials: number, hasPair: boolean): void {
    if (melds + partials >= targetMelds + 1) {
      best = Math.min(best, formula(melds, partials, hasPair));
      return;
    }

    const next = counts.findIndex((count) => count > 0);
    if (next === -1) {
      best = Math.min(best, formula(melds, partials, hasPair));
      return;
    }

    if (shapes.triplets && counts[next]! >= 3) {
      counts[next]! -= 3;
      search(melds + 1, partials, hasPair);
      counts[next]! += 3;
    }

    if (shapes.sequences && canStartChi(next) && counts[next + 1]! > 0 && counts[next + 2]! > 0) {
      counts[next]!--;
      counts[next + 1]!--;
      counts[next + 2]!--;
      search(melds + 1, partials, hasPair);
      counts[next]!++;
      counts[next + 1]!++;
      counts[next + 2]!++;
    }

    if (counts[next]! >= 2) {
      counts[next]! -= 2;
      if (!hasPair) search(melds, partials, true); // reserve as the pair
      if (shapes.triplets) search(melds, partials + 1, hasPair); // or as a proto-triplet
      counts[next]! += 2;
    }

    if (shapes.sequences && isSuited(next) && rankOf(next) <= 8 && counts[next + 1]! > 0) {
      counts[next]!--;
      counts[next + 1]!--;
      search(melds, partials + 1, hasPair);
      counts[next]!++;
      counts[next + 1]!++;
    }

    if (shapes.sequences && isSuited(next) && rankOf(next) <= 7 && counts[next + 2]! > 0) {
      counts[next]!--;
      counts[next + 2]!--;
      search(melds, partials + 1, hasPair);
      counts[next]!++;
      counts[next + 2]!++;
    }

    // Treat one copy of this tile as isolated dead weight and move on.
    counts[next]!--;
    search(melds, partials, hasPair);
    counts[next]!++;
  }

  search(0, 0, false);
  return best;
}



describe("calculateShanten", () => {
  it("is tenpai on a tanki (single-tile pair) wait: 4 melds + 1 floating tile", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 2t 3t 5o");
    expect(calculateShanten(hand, 0, true)).toBe(0);
  });

  it("is tenpai with 3 melds + a pair + a two-sided proto-run", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong 4t 5t");
    expect(calculateShanten(hand, 0, true)).toBe(0);
  });

  it("is 1-shanten with 3 melds + a pair + two unrelated isolated tiles", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong 1t 9o");
    expect(calculateShanten(hand, 0, true)).toBe(1);
  });

  it("is 1-shanten for the classic '5 blocks, no pair yet' shape", () => {
    // 3 melds + 2 proto-runs, no pair: 1-shanten, not 2 — completing one
    // proto-run and discarding the other's leftover reaches tanki tenpai.
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 2o 3o 5t 6t");
    expect(calculateShanten(hand, 0, true)).toBe(1);
  });

  it("gets strictly better as a hand approaches completion", () => {
    const farFromComplete = parseHand(
      "1w 4w 7w dong nan xi bei zhong fa bai 1t 5t 9o",
    );
    const closer = parseHand("1w 2w 3w 4w 5w 6w dong dong 1t 5t 9o 2o 4o");
    expect(calculateShanten(farFromComplete, 0, true)).toBeGreaterThan(calculateShanten(closer, 0, true));
  });

  it("is tenpai for a seven-pairs shape (6 pairs + 1 floating tile)", () => {
    const hand = parseHand("1w 1w 3w 3w 5w 5w 7t 7t 9t 9t dong dong zhong");
    expect(calculateShanten(hand, 0, true)).toBe(0);
  });

  it("ignores seven pairs where the ruleset does not allow it", () => {
    const hand = parseHand("1w 1w 3w 3w 5w 5w 7t 7t 9t 9t dong dong zhong");
    expect(calculateShanten(hand, 0, false)).toBeGreaterThan(0);
  });

  it("is tenpai for the thirteen-orphans 13-way wait (one of each, no duplicate)", () => {
    const hand = parseHand(
      "1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa bai",
    );
    expect(calculateShanten(hand, 0, true)).toBe(0);
  });

  it("is tenpai for thirteen orphans with one duplicated pair", () => {
    const hand = parseHand(
      "1w 1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa",
    );
    expect(calculateShanten(hand, 0, true)).toBe(0);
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
      expect(calculateShanten(parseHand(tokens), 0, true)).toBe(expected);
    });
  });
});

describe("calculateWenzhouShanten", () => {
  const joker = parseTile("9o");

  it("is complete (-1) for a real 5-melds-plus-pair hand, no wildcard needed", () => {
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o 5o",
    );
    expect(calculateWenzhouShanten(hand, joker)).toBe(-1);
  });

  it("is tenpai (0) one real tile short of the same hand, no wildcard involved", () => {
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o",
    );
    expect(calculateWenzhouShanten(hand, joker)).toBe(0);
  });

  it("treats a held wildcard as completing the hand outright when it fills the last gap", () => {
    // Same shape as the tenpai hand above, but with a 17th tile: a joker
    // filling the 3rd 5o. A real 17th tile of any kind makes a 16-tile
    // tenpai hand complete; a wildcard is no exception.
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o 9o",
    );
    expect(calculateWenzhouShanten(hand, joker)).toBe(-1);
  });

  it("reduces shanten by exactly one per held wildcard", () => {
    const noWildcard = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan 1o 4o 7o",
    );
    const oneWildcard = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan 1o 4o 9o",
    );
    const shantenNone = calculateWenzhouShanten(noWildcard, joker);
    const shantenOne = calculateWenzhouShanten(oneWildcard, joker);
    expect(shantenOne).toBe(shantenNone - 1);
  });

  it("never goes below -1 (already complete) even with excess wildcards", () => {
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 9o 9o 9o",
    );
    expect(calculateWenzhouShanten(hand, joker)).toBe(-1);
  });

  it("does not treat White Dragon as a wildcard — it only substitutes for the joker", () => {
    // Same 4 melds + nan pair, but 5o 5o bai: bai is not a wildcard (it only
    // stands in for 9o, the joker), so "5o 5o bai" is not a peng of 5o and
    // the hand is not complete.
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o bai",
    );
    expect(calculateWenzhouShanten(hand, joker)).toBeGreaterThan(-1);
  });

  it("lets White Dragon complete a meld of the joker's own identity", () => {
    // 9o is the joker; "9o 9o bai" is a peng of 9o (bai substitutes for 9o).
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 9o 9o bai",
    );
    expect(calculateWenzhouShanten(hand, joker)).toBe(-1);
  });

  it("accounts for melds already called (exposedMelds reduces the target)", () => {
    // 2 melds + pair needed in the concealed tiles, as if 3 melds were
    // already exposed via peng/chi/gang.
    const complete = parseHand("1w 1w 1w 2t 2t 2t dong dong");
    expect(calculateWenzhouShanten(complete, joker, 3)).toBe(-1);
    const oneShort = parseHand("1w 1w 1w 2t 2t dong dong");
    expect(calculateWenzhouShanten(oneShort, joker, 3)).toBe(0);
  });
});

describe("calculateShapedShanten", () => {
  const shapesList = [
    { sequences: true, triplets: true },
    { sequences: true, triplets: false },
    { sequences: false, triplets: true },
  ];

  it("matches the reference search and never beats it when restricted", () => {
    let seed = 12345;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let trial = 0; trial < 400; trial++) {
      const counts = new Uint8Array(34);
      let placed = 0;
      const size = trial % 3 === 0 ? 14 : 13;
      while (placed < size) {
        const tile = Math.floor(random() * 34);
        if (counts[tile]! < 4) { counts[tile]!++; placed++; }
      }
      const melds = trial % 4 === 0 ? 1 : 0;
      const target = 4 - melds;
      const hand = melds ? Uint8Array.from(counts).map((n, i) => (i < 3 ? 0 : n)) : counts;
      // Thirteen Orphans is outside the standard form, so skip hands near it.
      const orphanKinds = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33].filter((tile) => hand[tile]! > 0).length;
      if (orphanKinds >= 8) continue;
      const standard = calculateShapedShanten(hand, target, { sequences: true, triplets: true });
      expect(standard).toBe(referenceStandardShanten(Uint8Array.from(hand), target));
      for (const shapes of shapesList) expect(calculateShapedShanten(hand, target, shapes)).toBeGreaterThanOrEqual(standard);
    }
  });
});
