import { describe, expect, it } from "vitest";
import { scoreMcrHand } from "./mcr-scoring.js";
import { parseHand, parseTile } from "./tiles.js";
import { MCR_PATTERNS } from "./mcr-patterns.js";
import type { McrContext } from "./mcr-types.js";
import type { FixedMeld } from "./hand-structure.js";

const context: McrContext = { winningTile: parseTile("bei"), selfDrawn: false, seatWind: "nan", prevalentWind: "xi" };
const score = (tiles: string, overrides: Partial<McrContext> = {}, melds: FixedMeld[] = []) => scoreMcrHand({ concealed: parseHand(tiles), melds, context: { ...context, ...overrides } });
const ids = (result: ReturnType<typeof score>) => result?.entries.map(entry => entry.id) ?? [];

describe("MCR scoring", () => {
  it("defines the complete official catalogue", () => {
    expect(MCR_PATTERNS).toHaveLength(81);
    expect(new Set(MCR_PATTERNS.map(([id]) => id)).size).toBe(81);
  });

  it("preserves a fixed chi instead of awarding All Pungs", () => {
    const result = score("3w 4w 5w 3w 4w 5w dong dong dong bei bei", {}, [{ kind: "chi", tiles: ["3w", "4w", "5w"].map(parseTile), exposed: true }]);
    expect(ids(result)).toContain("pure-triple-chi");
    expect(ids(result)).not.toContain("all-pengs");
    expect(result?.canWin).toBe(true);
  });

  it("never uses flowers to reach the qualifying minimum", () => {
    const result = score("2w 3w 4w 4t 5t 6t 7o 8o 9o 1t 2t 3t bei bei", { flowers: [34, 35, 36, 37, 38, 39, 40, 41] });
    expect(result!.qualifyingPoints).toBeLessThan(8);
    expect(result!.totalPoints).toBeGreaterThanOrEqual(8);
    expect(result!.canWin).toBe(false);
  });

  it("accepts two pairs from four identical tiles", () => {
    const result = score("1w 1w 1w 1w 3w 3w 5t 5t 7t 7t dong dong bei bei");
    expect(ids(result)).toContain("seven-pairs");
    expect(ids(result)).toContain("tile-hog");
  });

  it("scores honors and knitted tiles and the knitted-straight form", () => {
    expect(ids(score("1w 4w 7w 2t 5t 8t 3o dong nan xi bei zhong fa bai", { winningTile: parseTile("bai") }))).toContain("greater-honors-and-knitted-tiles");
    expect(ids(score("1w 4w 7w 2t 5t 8t 3o 6o 9o 2w 3w 4w bei bei"))).toContain("knitted-straight");
  });

  it("tests Nine Gates from the pre-win shape", () => {
    const hand = "1w 1w 1w 2w 3w 4w 5w 5w 6w 7w 8w 9w 9w 9w";
    expect(ids(score(hand, { winningTile: parseTile("5w") }))).toContain("nine-gates");
    expect(ids(score(hand, { winningTile: parseTile("1w") }))).not.toContain("nine-gates");
  });

  it("scores disjoint concealed-gang pairs without suppressing them under Four Kongs", () => {
    const melds: FixedMeld[] = ["dong", "nan", "xi", "bei"].map(tile => ({ kind: "gang", tiles: Array(4).fill(parseTile(tile)), exposed: false }));
    const result = score("fa fa", { winningTile: parseTile("fa"), selfDrawn: true, flowers: [34, 35, 36, 37, 38, 39, 40, 41] }, melds);
    expect(result?.totalPoints).toBe(332);
    expect(ids(result).filter(id => id === "two-concealed-gangs")).toHaveLength(2);
    expect(ids(result)).not.toContain("single-wait");
  });

  it("distinguishes concealed triplets on discard versus self-draw", () => {
    const hand = "2w 2w 2w 5t 5t 5t 7o 7o 7o dong dong dong bei bei";
    expect(ids(score(hand, { winningTile: parseTile("2w") }))).toContain("three-concealed-pengs");
    expect(ids(score(hand, { winningTile: parseTile("2w"), selfDrawn: true }))).toContain("four-concealed-pengs");
  });

  it("rejects a fifth tile and a missing winning tile", () => {
    expect(score("1w 1w 1w 1w 1w 2t 3t 4t 5o 6o 7o dong bei bei")).toBeNull();
    expect(score("1w 2w 3w 4w 5w 6w 7w 8w 9w 2t 3t 4t dong dong")).toBeNull();
  });
});

describe("MCR combination boundaries", () => {
  const meld = (tiles: string, exposed = true): FixedMeld => {
    const values = tiles.split(" ").map(parseTile);
    return { tiles: values, kind: values.length === 4 ? "gang" : values[0] === values[1] ? "peng" : "chi", exposed };
  };

  it("retains two disjoint Double Pungs under All Terminals (appendix 8)", () => {
    const result = score("9o 9o", { winningTile: parseTile("9o") }, ["1w 1w 1w", "9w 9w 9w", "1t 1t 1t", "9t 9t 9t"].map(t => meld(t)));
    expect(ids(result).filter(id => id === "double-peng")).toHaveLength(2);
    expect(ids(result)).not.toContain("terminal-honor-peng");
  });

  it("counts a unique wait when the alternative would require a fifth owned copy", () => {
    const result = score("6w 6w 6w 7w 8w 8w 8w 8w 2t 2t 2t 7o 8o 9o", { winningTile: parseTile("7w") });
    expect(result?.qualifyingPoints).toBe(8);
    expect(ids(result)).toContain("closed-wait");
  });

  it("does not turn a two-sided wait into a Closed Wait", () => {
    const result = score("6w 6w 6w 7w 8w 8w 8w 2t 2t 2t 7o 8o 9o 8w", { winningTile: parseTile("6w") });
    expect(ids(result)).not.toContain("closed-wait");
  });

  it("keeps an independent fourth chi's bonus after a Pure Straight", () => {
    const result = score("bei bei", {}, ["1w 2w 3w", "4w 5w 6w", "7w 8w 9w", "1t 2t 3t"].map(t => meld(t)));
    expect(ids(result)).toContain("pure-straight");
    expect(ids(result)).toContain("mixed-double-chi");
    expect(ids(result)).not.toContain("short-straight");
    expect(ids(result)).not.toContain("two-terminal-chis");
  });

  it("cannot reuse three chis to count all three pairwise combinations", () => {
    const result = score("2o 2o 2o bei bei", {}, ["1w 2w 3w", "4w 5w 6w", "1t 2t 3t"].map(t => meld(t)));
    expect(ids(result).filter(id => ["mixed-double-chi", "short-straight"].includes(id))).toHaveLength(2);
  });

  it("values one exposed and one concealed gang at six without double counting", () => {
    const result = score("2w 3w 4w 4t 5t 6t bei bei", {}, [meld("1t 1t 1t 1t"), meld("7o 7o 7o 7o", false)]);
    expect(result?.entries.find(entry => entry.id === "two-melded-gangs")?.points).toBe(6);
    expect(ids(result)).not.toContain("concealed-gang");
    expect(ids(result)).not.toContain("melded-gang");
  });

  it("does not award Last Tile in addition to Robbing the Kong", () => {
    const result = score("2w 3w 4w 4t 5t 6t 7o 8o 9o 1t 2t 3t bei bei", { lastTile: true, robbingGang: true });
    expect(ids(result)).toContain("robbing-gang");
    expect(ids(result)).not.toContain("last-tile");
  });

  it("awards Pure Terminal Chows only with the pair of fives", () => {
    const result = score("1w 2w 3w 1w 2w 3w 7w 8w 9w 7w 8w 9w 4w 4w", { winningTile: parseTile("4w") });
    expect(ids(result)).not.toContain("pure-terminal-chis");
  });

  it("does not rescue a one-point hand with Chicken Hand", () => {
    const result = score("4t 5t 6t 6o 7o 8o 3o 3o 3o bei bei", { winningTile: parseTile("4t"), selfDrawn: true }, [meld("1w 2w 3w")]);
    expect(result?.qualifyingPoints).toBe(1);
    expect(result?.canWin).toBe(false);
    expect(ids(result)).not.toContain("chicken-hand");
  });
});
