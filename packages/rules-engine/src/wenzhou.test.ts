import { describe, expect, it } from "vitest";
import {
  canCompleteWenzhouEightPairs,
  canCompleteWenzhouHand,
  eightPairsUsesPhysicalWildcard,
  isWenzhouAllTriplets,
  isWildcard,
  possibleWenzhouChis,
  possibleWenzhouChisFromWildcard,
  spendForIdentity,
  usesPhysicalWildcard,
  wenzhouUniformClaimTargets,
  wenzhouUniformMelds,
  wildcardCount,
  WHITE_DRAGON,
} from "./wenzhou.js";
import { parseHand, parseTile } from "./tiles.js";

describe("isWildcard", () => {
  it("matches the joker tile itself", () => {
    expect(isWildcard(parseTile("4t"), parseTile("4t"))).toBe(true);
  });

  it("does not match White Dragon — Caishen is not a wildcard", () => {
    expect(isWildcard(WHITE_DRAGON, parseTile("4t"))).toBe(false);
  });

  it("rejects every other tile", () => {
    expect(isWildcard(parseTile("5t"), parseTile("4t"))).toBe(false);
  });
});

describe("wildcardCount", () => {
  it("counts only the joker tile's own copies", () => {
    const hand = parseHand("4t 4t zhong zhong bai bai bai");
    expect(wildcardCount(hand, parseTile("4t"))).toBe(2);
  });

  it("counts White Dragon copies when the joker itself is White Dragon", () => {
    const hand = parseHand("bai bai bai");
    expect(wildcardCount(hand, WHITE_DRAGON)).toBe(3);
  });
});

describe("canCompleteWenzhouHand", () => {
  const joker = parseTile("9o"); // a tile absent from every hand below, so it never accidentally appears as a "real" tile too.

  it("accepts a plain win shape with no wildcards at all", () => {
    // 5 pengs + pair, 17 tiles.
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("rejects a hand with no valid grouping and no wildcards to fix it", () => {
    const hand = parseHand("1w 2w 4w 5w 7w 8o dong nan xi bei zhong fa fa fa fa fa");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(false);
  });

  it("lets a wildcard complete the pair", () => {
    // nan alone (no pair partner) + one joker (9o) to complete it.
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan 9o");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("lets a wildcard complete a chi at the start position", () => {
    // Wildcard stands in for 1w; real 2w, 3w present.
    const hand = parseHand("9o 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("lets a wildcard complete a chi at the middle position", () => {
    // Wildcard stands in for 2w; real 1w, 3w present.
    const hand = parseHand("1w 9o 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("lets a wildcard complete a chi at the end position", () => {
    // Wildcard stands in for 3w; real 1w, 2w present.
    const hand = parseHand("1w 2w 9o 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("lets a wildcard complete a peng", () => {
    // Wildcard stands in for the 3rd 1w.
    const hand = parseHand("1w 1w 9o 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("uses multiple wildcards spread across separate groups", () => {
    // Two 9o (joker) tiles: one completes a peng, one completes the pair.
    const hand = parseHand("1w 1w 9o 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan 9o");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("forms a meld entirely from wildcards once real tiles run out", () => {
    // 4 melds of real tiles + pair, plus 3 bare jokers as the 5th meld.
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong 9o 9o 9o");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("rejects when there aren't enough wildcards to cover the shortfall", () => {
    // Same shape as the peng case above, but the joker only appears once,
    // not twice — one short of completing both the peng and the pair.
    const hand = parseHand("1w 1w 9o 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan xi");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(false);
  });

  it("lets a wildcard extend a chi downward from the top of a suit block", () => {
    // 8w 9w + a wildcard legitimately completes 7w-8w-9w, entirely within
    // wan — this is *not* a boundary crossing (it never reaches "10w").
    const hand = parseHand("8w 9w 9o 1t 1t 1t 2o 2o 2o dong dong dong zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("never lets a chi cross a suit boundary, even with no wildcards involved", () => {
    // 9w can only ever join 7w-8w-9w (same suit) — never 1t/2t next to it in
    // raw tile-index space, which would be a different suit entirely. With
    // no 7w/8w and no wildcards to cover them, 9w/1t/2t (adjacent in index,
    // not in suit) have nowhere legal to go together.
    const hand = parseHand("9w 1t 2t 3o 3o 3o 4o 4o 4o dong dong dong zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(false);
  });

  it("does not treat White Dragon as a wildcard — it only substitutes for the joker", () => {
    // Same shape as the peng-completion case, but White Dragon instead of the
    // literal joker: bai stands in for 9o (the joker), not 1w, so "1w 1w bai"
    // is not a peng of 1w and the hand is not complete.
    const hand = parseHand("1w 1w bai 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(false);
  });

  it("lets White Dragon complete a meld of the joker's own identity", () => {
    // "9o 9o bai" is a peng of 9o (bai substitutes for 9o specifically).
    const hand = parseHand("9o 9o bai 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, joker)).toBe(true);
  });

  it("still works with no special-casing when the joker itself is White Dragon", () => {
    const hand = parseHand("1w 1w bai 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouHand(hand, 5, WHITE_DRAGON)).toBe(true);
  });

  it("accounts for melds already called (meldsNeeded less than 5)", () => {
    // Only 2 melds + pair needed in the concealed tiles, as if 3 melds were
    // already exposed via peng/chi/gang.
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong");
    expect(canCompleteWenzhouHand(hand, 2, joker)).toBe(true);
    expect(canCompleteWenzhouHand(hand, 3, joker)).toBe(false);
  });

  describe("allowWildcardPair: false (Niu pair restriction)", () => {
    it("still accepts a hand whose pair is two real tiles", () => {
      const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
      expect(canCompleteWenzhouHand(hand, 5, joker, false)).toBe(true);
    });

    it("rejects a hand that can only pair via a wildcard", () => {
      // Same shape as "lets a wildcard complete the pair" above — nan has no
      // real partner, only the joker.
      const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan 9o");
      expect(canCompleteWenzhouHand(hand, 5, joker, false)).toBe(false);
      // The same hand is still a valid win with wildcard pairs allowed
      // (self-drawn, or the Niu restriction off) — confirms the rejection
      // above is specifically about the pair, not the hand shape.
      expect(canCompleteWenzhouHand(hand, 5, joker, true)).toBe(true);
    });

    it("still lets a wildcard complete a meld, just not the pair", () => {
      // The pair (zhong zhong) is real; the joker instead completes the 1w
      // peng's third copy.
      const hand = parseHand("1w 1w 9o 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong nan nan nan");
      expect(canCompleteWenzhouHand(hand, 5, joker, false)).toBe(true);
    });

    it("picks a real-paired decomposition over a wildcard-paired one when both exist", () => {
      // 9o could either complete zhong zhong into a peng (leaving nan nan as
      // a real pair) or fill the pair itself alongside a lone nan — only the
      // first decomposition has a real pair, and that's the one this must
      // find.
      const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong nan nan 9o");
      expect(canCompleteWenzhouHand(hand, 5, joker, false)).toBe(true);
    });
  });
});

describe("usesPhysicalWildcard", () => {
  const joker = parseTile("9o");

  it("is false for a hand with no wildcards at all", () => {
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(usesPhysicalWildcard(hand, 5, joker)).toBe(false);
  });

  it("is true when a physical joker completes a meld", () => {
    const hand = parseHand("1w 1w 9o 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(usesPhysicalWildcard(hand, 5, joker)).toBe(true);
  });

  it("is true when a physical joker completes the pair", () => {
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan 9o");
    expect(usesPhysicalWildcard(hand, 5, joker)).toBe(true);
  });

  it("is false when White Dragon alone fills the joker's own identity — no physical joker copy present at all", () => {
    const hand = parseHand("bai bai bai 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(usesPhysicalWildcard(hand, 5, joker)).toBe(false);
  });
});

describe("canCompleteWenzhouEightPairs", () => {
  const joker = parseTile("9o");

  it("accepts 7 pairs plus one triplet standing in for the 8th pair", () => {
    const hand = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 7w 8w 8w 8w");
    expect(canCompleteWenzhouEightPairs(hand, joker)).toBe(true);
  });

  it("rejects a standard 5-triplets-plus-pair hand — that's not 8 groups", () => {
    const hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(canCompleteWenzhouEightPairs(hand, joker)).toBe(false);
  });

  it("rejects 8 clean pairs with no triplet at all — this ruleset's own resolution requires exactly one", () => {
    const hand = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 7w 8w 8w");
    expect(canCompleteWenzhouEightPairs(hand, joker)).toBe(false);
  });

  it("lets a wildcard complete a pair", () => {
    const hand = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 8w 8w 8w 9o");
    expect(canCompleteWenzhouEightPairs(hand, joker)).toBe(true);
  });

  it("lets a wildcard complete the triplet", () => {
    const hand = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 7w 8w 9o 9o");
    expect(canCompleteWenzhouEightPairs(hand, joker)).toBe(true);
  });
});

describe("eightPairsUsesPhysicalWildcard", () => {
  const joker = parseTile("9o");

  it("is false for an all-natural 8-pairs hand", () => {
    const hand = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 7w 8w 8w 8w");
    expect(eightPairsUsesPhysicalWildcard(hand, joker)).toBe(false);
  });

  it("is true once a physical joker is needed to complete it", () => {
    const hand = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 8w 8w 8w 9o");
    expect(eightPairsUsesPhysicalWildcard(hand, joker)).toBe(true);
  });
});

describe("isWenzhouAllTriplets", () => {
  const joker = parseTile("9o");

  it("accepts 5 real triplets plus a real pair, fully concealed", () => {
    const concealed = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(isWenzhouAllTriplets(5, [], concealed, null, joker)).toBe(true);
  });

  it("accepts with the winning tile completing the pair", () => {
    const concealed = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan");
    expect(isWenzhouAllTriplets(5, [], concealed, parseTile("nan"), joker)).toBe(true);
  });

  it("rejects any chi among the exposed melds", () => {
    const concealed = parseHand("2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    const chi = { kind: "chi" as const, tiles: [parseTile("1w"), parseTile("2w"), parseTile("3w")] };
    expect(isWenzhouAllTriplets(4, [chi], concealed, null, joker)).toBe(false);
  });

  it("rejects a physical joker spent in an exposed peng", () => {
    const concealed = parseHand("2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    const peng = { kind: "peng" as const, tiles: [parseTile("1w"), parseTile("1w"), joker] };
    expect(isWenzhouAllTriplets(4, [peng], concealed, null, joker)).toBe(false);
  });

  it("rejects a hand that needs a chi to complete (not all triplets)", () => {
    const concealed = parseHand("1w 2w 3w dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    expect(isWenzhouAllTriplets(5, [], concealed, null, joker)).toBe(false);
  });

  it("rejects if any physical joker tile is present, even if a natural decomposition exists elsewhere", () => {
    const concealed = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong nan nan 9o");
    expect(isWenzhouAllTriplets(5, [], concealed, null, joker)).toBe(false);
  });

  it("allows White Dragon to form its own natural triplet, unrelated to substituting for the joker", () => {
    const concealed = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o bai bai bai nan nan");
    expect(isWenzhouAllTriplets(5, [], concealed, null, joker)).toBe(true);
  });
});

describe("spendForIdentity", () => {
  const joker = parseTile("9o");

  it("prefers real copies alone when there are enough", () => {
    const hand = parseHand("1w 1w 1w 5o");
    expect(spendForIdentity(hand, parseTile("1w"), 3, joker)).toEqual([
      parseTile("1w"),
      parseTile("1w"),
      parseTile("1w"),
    ]);
  });

  it("fills a shortfall with the joker tile", () => {
    const hand = parseHand("1w 1w 9o");
    expect(spendForIdentity(hand, parseTile("1w"), 3, joker)).toEqual([
      parseTile("1w"),
      parseTile("1w"),
      joker,
    ]);
  });

  it("does not use White Dragon for a non-joker identity", () => {
    // bai only substitutes for the joker (9o), not for 1w — 1 real 1w + 1
    // joker + 1 bai still can't cover 3 copies of 1w.
    const hand = parseHand("1w 9o bai");
    expect(spendForIdentity(hand, parseTile("1w"), 3, joker)).toBeNull();
  });

  it("returns null when even every wildcard can't cover the count", () => {
    const hand = parseHand("1w 9o");
    expect(spendForIdentity(hand, parseTile("1w"), 3, joker)).toBeNull();
  });

  it("doesn't double-draw the joker's own stack when forming a meld of the joker's identity", () => {
    // 2 real jokers + 1 White Dragon should complete a "peng of the joker" —
    // the joker's own copies count as real here, not also as wildcard filler
    // for themselves.
    const hand = parseHand("9o 9o bai");
    expect(spendForIdentity(hand, joker, 3, joker)).toEqual([joker, joker, WHITE_DRAGON]);
  });

  it("uses only counts[WHITE_DRAGON] as the pool when the joker itself is White Dragon", () => {
    const hand = parseHand("1w 1w bai");
    expect(spendForIdentity(hand, parseTile("1w"), 3, WHITE_DRAGON)).toEqual([
      parseTile("1w"),
      parseTile("1w"),
      WHITE_DRAGON,
    ]);
    const short = parseHand("1w bai");
    expect(spendForIdentity(short, parseTile("1w"), 3, WHITE_DRAGON)).toBeNull();
  });
});

describe("possibleWenzhouChis", () => {
  const joker = parseTile("9o");

  it("returns no combos for a non-suited tile", () => {
    expect(possibleWenzhouChis(parseHand("dong dong"), parseTile("dong"), joker)).toEqual([]);
  });

  it("matches plain possibleChis behavior when no wildcard is involved", () => {
    // Holding 2w, 3w, 5w, and 6w around a discarded 4w supports all three
    // windows (2w-3w-4w, 3w-4w-5w, 4w-5w-6w) with no wildcard needed at all.
    const hand = parseHand("2w 3w 5w 6w");
    const tile = parseTile("4w");
    const melds = possibleWenzhouChis(hand, tile, joker).map((m) => [...m].sort((a, b) => a - b));
    expect(melds).toContainEqual([parseTile("2w"), parseTile("3w"), parseTile("4w")]);
    expect(melds).toContainEqual([parseTile("3w"), parseTile("4w"), parseTile("5w")]);
    expect(melds).toContainEqual([parseTile("4w"), parseTile("5w"), parseTile("6w")]);
    expect(melds).toHaveLength(3);
  });

  it("fills one missing slot with the joker", () => {
    // Holds 3w only; 4w is the discard; a joker covers the missing 5w.
    const hand = parseHand("3w 9o");
    const tile = parseTile("4w");
    const melds = possibleWenzhouChis(hand, tile, joker).map((m) => [...m].sort((a, b) => a - b));
    expect(melds).toContainEqual([parseTile("3w"), parseTile("4w"), joker].sort((a, b) => a - b));
  });

  it("uses White Dragon only to fill the joker's own rank in a run", () => {
    // Discard 8o; holding 7o + bai. The only viable run is 7o-8o-9o, whose
    // missing slot is 9o (the joker) — bai stands in for 9o specifically, so
    // the run completes. A missing slot of any other rank would not.
    const hand = parseHand("7o bai");
    const tile = parseTile("8o");
    const melds = possibleWenzhouChis(hand, tile, joker).map((m) => [...m].sort((a, b) => a - b));
    expect(melds).toEqual([[parseTile("7o"), parseTile("8o"), WHITE_DRAGON].sort((a, b) => a - b)]);
  });

  it("omits a window when there aren't enough wildcards to cover it", () => {
    const hand = parseHand("9o");
    const tile = parseTile("4w");
    const melds = possibleWenzhouChis(hand, tile, joker);
    // Exactly one wildcard: only a window missing at most one real tile can
    // succeed. 2w-3w-4w and 4w-5w-6w each need 2 (no 2w/3w or 5w/6w held);
    // 3w-4w-5w needs 2 as well (no 3w or 5w held) — every window here needs
    // 2, so none succeed with only 1 wildcard.
    expect(melds).toEqual([]);
  });

  it("never lets a chi cross a suit boundary even when jokers could otherwise cover it", () => {
    // Only the 7w-8w-9w window is geometrically valid for a discarded 9w
    // (canStartChi already rules out any window starting at rank 8 or 9) —
    // jokers fill both missing real tiles (7w, 8w) within that one window,
    // but no *additional* window crossing into tiao ever opens up.
    const hand = parseHand("9o 9o");
    const tile = parseTile("9w");
    const melds = possibleWenzhouChis(hand, tile, joker).map((m) => [...m].sort((a, b) => a - b));
    expect(melds).toEqual([[parseTile("9w"), joker, joker].sort((a, b) => a - b)]);
  });

  it("spends a single held joker only once", () => {
    // 7o-8o-9o would need the one 9o both at its own rank and as the missing 8o.
    expect(possibleWenzhouChis(parseHand("9o"), parseTile("7o"), joker)).toEqual([]);
    const melds = possibleWenzhouChis(parseHand("9o 9o"), parseTile("7o"), joker);
    expect(melds).toContainEqual([parseTile("7o"), joker, joker]);
    expect(melds.every((meld) => meld.filter((t) => t === joker).length <= 2)).toBe(true);
  });

  it("lets White Dragon take the joker's rank so a held joker can fill another slot", () => {
    const melds = possibleWenzhouChis(parseHand("9o bai"), parseTile("7o"), joker);
    expect(melds).toEqual([[parseTile("7o"), joker, WHITE_DRAGON]]);
  });
});

describe("wenzhouUniformClaimTargets", () => {
  const joker = parseTile("9o");

  it("includes every real-anchored identity a wildcard-plus-concealed peng could form", () => {
    const hand = parseHand("1w 9o 9o");
    const targets = wenzhouUniformClaimTargets(hand, 3, joker);
    expect(targets).toContain(parseTile("1w"));
    // The joker's own identity: 2 real copies already cover a peng (with
    // the discarded 3rd) without needing any further substitution.
    expect(targets).toContain(joker);
  });

  it("excludes an identity with zero real copies, even with wildcards to spare", () => {
    const hand = parseHand("9o 9o 9o 9o");
    expect(wenzhouUniformClaimTargets(hand, 3, joker)).not.toContain(parseTile("5o"));
  });

  it("requires more real+wildcard coverage for a gang than a peng", () => {
    // 1 real 1w + 1 joker: discard + 1w + joker covers a peng (3 total),
    // but a gang (4 total) needs one more than this hand can supply.
    const hand = parseHand("1w 9o");
    expect(wenzhouUniformClaimTargets(hand, 3, joker)).toContain(parseTile("1w"));
    expect(wenzhouUniformClaimTargets(hand, 4, joker)).not.toContain(parseTile("1w"));
  });
});

describe("wenzhouUniformMelds", () => {
  const joker = parseTile("9o");

  it("offers a gang and a wildcard-free peng for 2 real copies + a joker (real discard)", () => {
    const hand = parseHand("1w 1w 9o");
    const melds = wenzhouUniformMelds(hand, parseTile("1w"), joker, "real");
    expect(melds).toContainEqual([parseTile("1w"), parseTile("1w"), parseTile("1w")]);
    expect(melds).toContainEqual([parseTile("1w"), parseTile("1w"), parseTile("1w"), joker]);
    expect(melds).toHaveLength(2);
  });

  it("offers both a gang and a peng for 3 real copies", () => {
    const hand = parseHand("1w 1w 1w");
    const melds = wenzhouUniformMelds(hand, parseTile("1w"), joker, "real");
    expect(melds).toEqual([
      [parseTile("1w"), parseTile("1w"), parseTile("1w"), parseTile("1w")],
      [parseTile("1w"), parseTile("1w"), parseTile("1w")],
    ]);
  });

  it("offers a gang and a cheaper peng for 1 real copy + 2 jokers (real discard)", () => {
    const hand = parseHand("1w 9o 9o");
    const melds = wenzhouUniformMelds(hand, parseTile("1w"), joker, "real");
    expect(melds).toContainEqual([parseTile("1w"), parseTile("1w"), joker]);
    expect(melds).toContainEqual([parseTile("1w"), parseTile("1w"), joker, joker]);
    expect(melds).toHaveLength(2);
  });

  it("lists gangs before pengs so a first-meld caller still prefers the gang", () => {
    const hand = parseHand("1w 1w 9o");
    const melds = wenzhouUniformMelds(hand, parseTile("1w"), joker, "real");
    expect(melds[0]).toHaveLength(4);
    expect(melds[1]).toHaveLength(3);
  });

  it("offers a discarded caishen as both its own identity and the joker's", () => {
    const hand = parseHand("9o 9o");
    const melds = wenzhouUniformMelds(hand, parseTile("bai"), joker, "caishen");
    // Own identity: the two jokers stand in as White Dragon.
    expect(melds).toContainEqual([parseTile("bai"), joker, joker]);
    // The joker's identity: bai stands in as 9o.
    expect(melds).toContainEqual([joker, joker, parseTile("bai")]);
    expect(melds).toHaveLength(2);
  });
});

describe("possibleWenzhouChisFromWildcard", () => {
  const joker = parseTile("9o");

  it("finds a run anchored by concealed tiles unrelated to the wildcard's own rank", () => {
    const hand = parseHand("2w 3w");
    const melds = possibleWenzhouChisFromWildcard(hand, joker, joker).map((m) =>
      [...m].sort((a, b) => a - b),
    );
    expect(melds).toContainEqual([parseTile("2w"), parseTile("3w"), joker].sort((a, b) => a - b));
  });

  it("finds nothing at all with an empty hand — no real tile anywhere to anchor any run", () => {
    const hand = new Uint8Array(34);
    expect(possibleWenzhouChisFromWildcard(hand, joker, joker)).toEqual([]);
  });

  it("does not reuse the held joker that anchors the run", () => {
    // 8o-9o-7o: the held 9o anchors its own rank, so nothing is left to fill 8o.
    const melds = possibleWenzhouChisFromWildcard(parseHand("9o"), joker, joker);
    expect(melds.every((meld) => meld.filter((t) => t === joker).length <= 2)).toBe(true);
    expect(melds).toEqual([]);
  });

  it("never crosses a suit boundary", () => {
    const hand = parseHand("9w");
    const melds = possibleWenzhouChisFromWildcard(hand, joker, joker);
    for (const meld of melds) {
      if (meld.includes(parseTile("9w"))) {
        expect(meld.every((t) => t === joker || t < 9)).toBe(true);
      }
    }
  });
});
