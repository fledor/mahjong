import { describe, expect, it } from "vitest";
import { parseHand, parseTile } from "./tiles.js";
import { bestDiscard } from "./bot.js";
import { PlayerState } from "./game.js";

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
      { kind: "pung", tiles: [0, 0, 0], exposed: true },
    ]);
    expect(bestDiscard(p)).toBe(parseTile("1o"));
  });

  it("returns null for an empty hand", () => {
    expect(bestDiscard(player(""))).toBeNull();
  });
});
