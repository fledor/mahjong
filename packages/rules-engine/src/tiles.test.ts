import { describe, expect, it } from "vitest";
import {
  buildFullWall,
  canStartChow,
  isTerminal,
  isTerminalOrHonor,
  parseHand,
  parseTile,
  rankOf,
  suitOf,
  tileToString,
  totalTileCount,
} from "./tiles.js";

describe("parseTile / tileToString", () => {
  it("round-trips suited tiles", () => {
    for (const token of ["1w", "5w", "9w", "1t", "5t", "9t", "1o", "5o", "9o"]) {
      expect(tileToString(parseTile(token))).toBe(token);
    }
  });

  it("round-trips honor tiles", () => {
    for (const token of ["dong", "nan", "xi", "bei", "zhong", "fa", "bai"]) {
      expect(tileToString(parseTile(token))).toBe(token);
    }
  });

  it("rejects garbage tokens", () => {
    expect(() => parseTile("10w")).toThrow();
    expect(() => parseTile("5z")).toThrow();
  });
});

describe("parseHand", () => {
  it("builds a tile-count array from shorthand", () => {
    const counts = parseHand("1w 1w 2w dong dong");
    expect(counts[parseTile("1w")]).toBe(2);
    expect(counts[parseTile("2w")]).toBe(1);
    expect(counts[parseTile("dong")]).toBe(2);
    expect(totalTileCount(counts)).toBe(5);
  });

  it("accepts comma separation too", () => {
    const counts = parseHand("1w,2w,3w");
    expect(totalTileCount(counts)).toBe(3);
  });
});

describe("tile classification", () => {
  it("identifies terminals", () => {
    expect(isTerminal(parseTile("1w"))).toBe(true);
    expect(isTerminal(parseTile("9o"))).toBe(true);
    expect(isTerminal(parseTile("5t"))).toBe(false);
  });

  it("identifies terminal-or-honor", () => {
    expect(isTerminalOrHonor(parseTile("dong"))).toBe(true);
    expect(isTerminalOrHonor(parseTile("1w"))).toBe(true);
    expect(isTerminalOrHonor(parseTile("2w"))).toBe(false);
  });

  it("only allows chows to start at rank <= 7, within a suit", () => {
    expect(canStartChow(parseTile("7w"))).toBe(true);
    expect(canStartChow(parseTile("8w"))).toBe(false);
    expect(canStartChow(parseTile("dong"))).toBe(false);
  });

  it("reports suit correctly across block boundaries", () => {
    expect(suitOf(parseTile("9w"))).toBe("wan");
    expect(suitOf(parseTile("1t"))).toBe("tiao");
    expect(suitOf(parseTile("1o"))).toBe("tong");
    expect(rankOf(parseTile("1t"))).toBe(1);
  });
});

describe("buildFullWall", () => {
  it("has 144 tiles: 4 copies of each of 34 types plus 8 single flowers", () => {
    const wall = buildFullWall();
    expect(wall).toHaveLength(144);
    const counts = new Map<number, number>();
    for (const tile of wall) counts.set(tile, (counts.get(tile) ?? 0) + 1);
    expect(counts.size).toBe(42);
    for (let tile = 0; tile < 34; tile++) expect(counts.get(tile)).toBe(4);
    for (let tile = 34; tile < 42; tile++) expect(counts.get(tile)).toBe(1);
  });
});
