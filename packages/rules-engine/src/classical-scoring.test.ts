import { describe, expect, it } from "vitest";
import {
  isOnlyPossibleTile,
  scoreClassicalHands,
  scoreClassicalLosingHand,
  scoreClassicalWinningHand,
  type ClassicalHandInput,
  type ClassicalHandScore,
  type ClassicalWinContext,
} from "./classical-scoring.js";
import type { FixedMeld } from "./hand-structure.js";
import { empty, makeState } from "./test-fixtures.js";
import { FLOWER_START, parseHand, parseTile } from "./tiles.js";

function meld(kind: FixedMeld["kind"], tile: string, exposed = true): FixedMeld {
  const t = parseTile(tile);
  return { kind, tiles: kind === "chi" ? [t, t + 1, t + 2] : Array(kind === "gang" ? 4 : 3).fill(t), exposed };
}

const hand = (tiles: string) => (tiles ? parseHand(tiles) : empty());
const base = { melds: [], flowers: [], seatWind: "nan", prevalentWind: "dong", limit: 500 } as const;

function lose(tiles: string, opts: Partial<ClassicalHandInput> = {}): ClassicalHandScore {
  return scoreClassicalLosingHand({ ...base, concealed: hand(tiles), ...opts });
}

function context(tile: number, over: Partial<ClassicalWinContext>): ClassicalWinContext {
  return {
    tile,
    selfDrawn: false,
    fromDeadWall: false,
    lastLiveTile: false,
    lastDiscard: false,
    robbingGang: false,
    gangOnGang: false,
    heavenly: false,
    earthly: false,
    dealerNinthWin: false,
    onlyPossibleTile: false,
    ...over,
  };
}

/* The winning hand: the tiles held before the win plus the winning tile. */
function win(before: string, tile: string, over: Partial<ClassicalWinContext> = {}, opts: Partial<ClassicalHandInput> = {}): ClassicalHandScore {
  const t = parseTile(tile);
  const concealed = hand(before);
  concealed[t]!++;
  const score = scoreClassicalWinningHand({ ...base, concealed, win: context(t, over), ...opts });
  if (!score) throw new Error("not a complete hand");
  return score;
}

const names = (score: ClassicalHandScore) => score.entries.map((e) => e.name);

const SINGLE_5W = "1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o 5w";

describe("classical points for sets", () => {
  it("scores concealed pengs of simples and of terminals or honors", () => {
    expect(lose("2w 2w 2w 9o 9o 9o")).toMatchObject({ points: 12, doubles: 0, total: 12 });
  });

  it("scores exposed pengs and gangs at half the concealed value", () => {
    const melds = [meld("peng", "3t"), meld("peng", "1w"), meld("gang", "5o"), meld("gang", "9t")];
    expect(lose("", { melds })).toMatchObject({ points: 2 + 4 + 8 + 16, doubles: 0 });
  });

  it("scores concealed gangs", () => {
    expect(lose("", { melds: [meld("gang", "6w", false), meld("gang", "9w", false)] }).points).toBe(16 + 32);
  });

  it("scores dragon, seat wind and prevalent wind pairs, and both for a double wind", () => {
    expect(lose("zhong zhong").points).toBe(2);
    expect(lose("nan nan").points).toBe(2);
    expect(lose("dong dong", { seatWind: "dong" }).points).toBe(4);
    expect(lose("5w 5w").points).toBe(0);
  });

  it("scores four points per flower or season", () => {
    expect(lose("", { flowers: [FLOWER_START, FLOWER_START + 6] }).points).toBe(8);
  });
});

describe("classical doubles for every hand", () => {
  it("doubles for the own flower and season together", () => {
    // South's season and flower are the second of each set.
    expect(lose("", { flowers: [FLOWER_START + 1, FLOWER_START + 5] })).toMatchObject({ points: 8, doubles: 1, total: 16 });
    expect(lose("", { flowers: [FLOWER_START + 1] })).toMatchObject({ points: 4, doubles: 0 });
  });

  it("doubles for all four flowers or all four seasons", () => {
    expect(lose("", { flowers: [38, 39, 40, 41] })).toMatchObject({ points: 16, doubles: 1 });
    expect(lose("", { flowers: [34, 35, 36, 37, 38, 39, 40, 41] })).toMatchObject({ points: 32, doubles: 3, total: 256 });
  });

  it("doubles for a dragon peng, and twice for a peng of a wind that is both seat and prevalent", () => {
    expect(lose("zhong zhong zhong")).toMatchObject({ points: 8, doubles: 1, total: 16 });
    expect(lose("dong dong dong", { seatWind: "dong" })).toMatchObject({ points: 8, doubles: 2, total: 32 });
  });

  it("doubles for three concealed pengs", () => {
    expect(lose("2w 2w 2w 3t 3t 3t 4o 4o 4o")).toMatchObject({ points: 12, doubles: 1, total: 24 });
  });

  it("adds Small Three Dragons to the doubles of its pengs", () => {
    const score = lose("zhong zhong zhong fa fa fa bai bai");
    expect(score).toMatchObject({ points: 18, doubles: 3, total: 144 });
    expect(names(score)).toContain("Small Three Dragons");
  });

  it("gives a losing Great Three Dragons two doubles, five with its pengs", () => {
    const score = lose("", { melds: [meld("peng", "zhong"), meld("peng", "fa"), meld("peng", "bai")] });
    expect(score).toMatchObject({ points: 12, doubles: 5, total: 384, limitHand: null });
  });

  it("gives a losing Great Four Winds two doubles", () => {
    const score = lose("", { melds: ["dong", "nan", "xi", "bei"].map((w) => meld("peng", w)) });
    expect(score).toMatchObject({ points: 16, doubles: 4, total: 256 });
  });
});

describe("classical losing hands", () => {
  it("counts only the best single pair", () => {
    expect(lose("zhong zhong fa fa 5w 5w").points).toBe(2);
  });

  it("counts four undeclared tiles as a concealed peng", () => {
    expect(lose("3w 3w 3w 3w").points).toBe(4);
  });

  it("caps a losing hand at the limit", () => {
    const score = lose("", { limit: 100, melds: ["dong", "nan", "xi", "bei"].map((w) => meld("peng", w)) });
    expect(score).toMatchObject({ raw: 256, total: 100 });
  });
});

describe("classical winning hands", () => {
  it("scores a peng completed by a discard as exposed, keeping the hand fully concealed", () => {
    const before = "5o 5o 2w 2w 3t 4t 5t 6o 7o 8o 1w 2w 3w";
    const discard = win(before, "5o");
    expect(discard).toMatchObject({ points: 22, doubles: 1, total: 44 });
    expect(names(discard)).toEqual(expect.arrayContaining(["Going Out", "Exposed Peng", "Fully Concealed Hand"]));
    expect(win(before, "5o", { selfDrawn: true })).toMatchObject({ points: 26, doubles: 1, total: 52 });
  });

  it("adds the pair and only-possible-tile bonuses, four for an honor pair", () => {
    expect(win("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o zhong", "zhong", { onlyPossibleTile: true })).toMatchObject({ points: 28, doubles: 1, total: 56 });
    const simple = win(SINGLE_5W, "5w", { onlyPossibleTile: true });
    expect(simple).toMatchObject({ points: 24, doubles: 2, total: 96 });
    expect(names(simple)).toEqual(expect.arrayContaining(["Completing the Pair", "Only Possible Tile", "Zero-Point Hand"]));
  });

  it("loses the zero-point double with a flower", () => {
    const score = win(SINGLE_5W, "5w", { onlyPossibleTile: true }, { flowers: [FLOWER_START] });
    expect(score).toMatchObject({ points: 28, doubles: 1, total: 56 });
    expect(names(score)).not.toContain("Zero-Point Hand");
  });

  it("judges the only possible tile by the hand's shape", () => {
    expect(isOnlyPossibleTile(parseHand("1w 2w 4t 5t 6t 7o 8o 9o 2o 3o 4o 9t 9t"), [])).toBe(true);
    expect(isOnlyPossibleTile(parseHand("5o 5o 2w 2w 3t 4t 5t 6o 7o 8o 1w 2w 3w"), [])).toBe(false);
    expect(isOnlyPossibleTile(parseHand(SINGLE_5W), [])).toBe(true);
  });

  it("doubles three times for one suit and once for one suit with honors", () => {
    expect(win("4w 5w 6w 7w 8w 9w 2w 3w 4w 5w", "5w", {}, { melds: [meld("chi", "1w")] })).toMatchObject({ points: 22, doubles: 4, total: 352 });
    const mixed = win("4w 5w 6w 7w 8w 9w zhong zhong zhong 5w", "5w", {}, { melds: [meld("chi", "1w")] });
    expect(mixed).toMatchObject({ points: 30, doubles: 2, total: 120 });
    expect(names(mixed)).toContain("Mixed One Suit");
  });

  it("doubles for no chi and for only terminals and honors", () => {
    const score = win("dong dong dong 9o 9o 1o 1o", "1o", {}, { melds: [meld("peng", "1w"), meld("peng", "9t")] });
    expect(score).toMatchObject({ points: 40, doubles: 3, total: 320 });
    expect(names(score)).toEqual(expect.arrayContaining(["All Pengs", "Mixed Orphans", "Prevalent Wind"]));
  });

  it("caps a winning hand at the limit", () => {
    const score = win("dong dong dong 9o 9o 1o 1o", "1o", {}, { limit: 300, melds: [meld("peng", "1w"), meld("peng", "9t")] });
    expect(score).toMatchObject({ raw: 320, total: 300, limitHand: null });
  });

  it("doubles for a dead-wall tile, the last tile, the last discard and robbing a gang", () => {
    const zimo = { selfDrawn: true, onlyPossibleTile: true };
    expect(win(SINGLE_5W, "5w", { ...zimo, fromDeadWall: true })).toMatchObject({ points: 26, doubles: 3, total: 208 });
    expect(names(win(SINGLE_5W, "5w", { ...zimo, lastLiveTile: true }))).toContain("Win by Last Catch");
    expect(win(SINGLE_5W, "5w", { onlyPossibleTile: true, lastDiscard: true })).toMatchObject({ doubles: 3, total: 192 });
    expect(names(win(SINGLE_5W, "5w", { onlyPossibleTile: true, robbingGang: true }))).toContain("Robbing the Gang");
  });

  it("adds Small Three Dragons for the winner", () => {
    const score = win("zhong zhong zhong fa fa fa bai 1w 2w 3w 4t 5t 6t", "bai", { onlyPossibleTile: true }, { limit: 1000 });
    expect(score).toMatchObject({ points: 44, doubles: 4, total: 704 });
  });
});

describe("classical limit hands", () => {
  const limit = (score: ClassicalHandScore) => [score.limitHand, score.total];

  it("scores circumstance limits on any complete hand", () => {
    expect(limit(win(SINGLE_5W, "5w", { selfDrawn: true, heavenly: true }))).toEqual(["Heavenly Hand", 500]);
    expect(limit(win(SINGLE_5W, "5w", { earthly: true }))).toEqual(["Earthly Hand", 500]);
    expect(limit(win(SINGLE_5W, "5w", { dealerNinthWin: true }))).toEqual(["Nine Successive Wins", 500]);
    expect(limit(win(SINGLE_5W, "5w", { selfDrawn: true, gangOnGang: true }))).toEqual(["Gang on Gang", 500]);
  });

  it("scores the themed tile limits only on their tile and circumstance", () => {
    const plum = "1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o 5o";
    expect(win(plum, "5o", { selfDrawn: true, fromDeadWall: true }).limitHand).toBe("Plum Blossom on the Roof");
    expect(win(plum, "5o", { selfDrawn: true }).limitHand).toBeNull();
    expect(win("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o 1o", "1o", { selfDrawn: true, lastLiveTile: true }).limitHand).toBe("Moon from the Bottom of the Sea");
    expect(win("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o 2t", "2t", { robbingGang: true }).limitHand).toBe("Scratching a Carrying Pole");
  });

  it("scores Thirteen Orphans and Nine Gates", () => {
    expect(win("1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa bai", "bai").limitHand).toBe("Thirteen Orphans");
    expect(win("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w", "5w").limitHand).toBe("Nine Gates");
    // Nine Gates tiles plus 3w, completed from another pre-win shape: a concealed one-suit hand.
    expect(win("1w 1w 1w 2w 3w 3w 4w 5w 6w 7w 8w 9w 9w", "9w").limitHand).toBe("Concealed Pure One Suit");
  });

  it("scores a concealed one-suit hand as a limit even when won on a discard", () => {
    expect(win("1w 2w 3w 4w 5w 6w 7w 8w 9w 2w 3w 4w 5w", "5w").limitHand).toBe("Concealed Pure One Suit");
  });

  it("scores Hidden Treasure only for a self-drawn hand of four concealed pengs", () => {
    expect(win("2w 2w 2w 3t 3t 3t 4o 4o 4o 6w 6w 6w 7t", "7t", { selfDrawn: true }).limitHand).toBe("Hidden Treasure");
    const discard = win("2w 2w 2w 3t 3t 3t 4o 4o 4o 6w 6w 7t 7t", "6w");
    expect(discard).toMatchObject({ limitHand: null, points: 34, doubles: 3, total: 272 });
  });

  it("scores All Honors, All Terminals and All Green", () => {
    expect(win("dong dong dong nan nan nan xi xi xi zhong zhong zhong fa", "fa").limitHand).toBe("All Honors");
    expect(win("1w 1w 1w 9w 9w 9w 1t 1t 1t 9t 9t 9t 1o", "1o").limitHand).toBe("All Terminals");
    expect(win("2t 3t 4t 2t 3t 4t 6t 6t 6t 8t 8t fa fa", "fa").limitHand).toBe("All Green");
  });

  it("scores Twisting Snake with a pair of 2, 5 or 8", () => {
    expect(win("2o 3o 4o 5o 6o 7o 8o 9o 9o 9o", "5o", {}, { melds: [meld("peng", "1o")] }).limitHand).toBe("Twisting Snake");
    expect(win("1o 1o 1o 2o 3o 4o 5o 6o 7o 8o", "2o", {}, { melds: [meld("peng", "9o")] }).limitHand).toBe("Twisting Snake");
  });

  it("scores All Gangs and Great Four Winds", () => {
    const gangs = ["2w", "3t", "4o", "6w"].map((t) => meld("gang", t));
    expect(win("5w", "5w", {}, { melds: gangs }).limitHand).toBe("All Gangs");
    expect(win("5w", "5w", {}, { melds: ["dong", "nan", "xi", "bei"].map((w) => meld("peng", w)) }).limitHand).toBe("Great Four Winds");
  });

  it("scores Great Three Dragons only with a peng or gang as the fourth set", () => {
    const dragons = [meld("peng", "zhong"), meld("peng", "fa"), meld("peng", "bai")];
    expect(win("2w 2w 2w 9t", "9t", {}, { melds: dragons }).limitHand).toBe("Great Three Dragons");
    // With a chi it is no limit hand, but its 2 doubles still count, as in every hand.
    expect(win("2w 3w 4w 9t", "9t", {}, { melds: dragons, limit: 1000 })).toMatchObject({ limitHand: null, points: 36, doubles: 5, total: 1000 });
    expect(win("2w 3w 4w 9t", "9t", {}, { melds: dragons, limit: 1000 }).raw).toBe(36 * 32);
  });
});

describe("scoring a won classical hand", () => {
  it("scores the winner and every loser", () => {
    const winner = parseHand(SINGLE_5W);
    const state = makeState([hand(""), winner, hand("zhong zhong zhong"), hand("")], {
      ruleset: "classical",
      phase: "won",
      win: { seat: 1, type: "hu", tile: parseTile("5w"), discarder: 0 },
    });
    expect(scoreClassicalHands(state)!.map((s) => s.total)).toEqual([0, 96, 16, 0]);
  });
});
