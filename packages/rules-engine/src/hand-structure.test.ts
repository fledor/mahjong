import { describe, expect, it } from "vitest";
import { decomposeHand, physicalHandCounts, type FixedMeld } from "./hand-structure.js";
import { parseHand, parseTile } from "./tiles.js";

const chi: FixedMeld = { kind: "chi", tiles: ["3w", "4w", "5w"].map(parseTile), exposed: true };

describe("structured hand decomposition", () => {
  it("keeps an exposed chi fixed while enumerating the concealed remainder", () => {
    const groups = decomposeHand({ concealed: parseHand("3w 4w 5w 3w 4w 5w dong dong dong bei bei"), melds: [chi] });
    expect(groups).toHaveLength(1);
    expect(groups[0]!.filter(group => group.type === "chi")).toHaveLength(3);
    expect(groups[0]!.find(group => group.fixedIndex === 0)).toEqual({ type: "chi", tile: parseTile("3w"), exposed: true, fixedIndex: 0 });
  });

  it.each([true, false])("preserves a declared gang with exposed=%s", exposed => {
    const meld: FixedMeld = { kind: "gang", tiles: Array(4).fill(parseTile("3w")), exposed };
    const hand = { concealed: parseHand("4w 4w 4w 5w 5w 5w 2t 3t 4t bei bei"), melds: [meld] };
    expect(physicalHandCounts(hand)![parseTile("3w")]).toBe(4);
    expect(decomposeHand(hand)[0]!.find(group => group.fixedIndex === 0)).toEqual({ type: "gang", tile: parseTile("3w"), exposed, fixedIndex: 0 });
  });

  it("still explores alternative groupings when all affected tiles are concealed", () => {
    expect(decomposeHand({ concealed: parseHand("3w 3w 3w 4w 4w 4w 5w 5w 5w dong dong dong bei bei"), melds: [] })).toHaveLength(2);
  });

  it("rejects invalid physical counts and malformed melds", () => {
    expect(decomposeHand({ concealed: parseHand("3w 3w 3w 3w 4w 5w dong dong dong bei bei"), melds: [chi] })).toEqual([]);
    expect(decomposeHand({ concealed: parseHand("3w 4w 5w 3w 4w 5w dong dong dong bei bei"), melds: [{ ...chi, tiles: [0, 1, 3] }] })).toEqual([]);
  });
});
