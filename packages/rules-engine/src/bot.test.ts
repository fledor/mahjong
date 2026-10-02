import { describe, expect, it } from "vitest";
import { parseHand, parseTile } from "./tiles.js";
import { bestDiscard } from "./bot.js";
import { PlayerState } from "./index.js";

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
