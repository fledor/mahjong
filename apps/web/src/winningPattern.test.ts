import { describe, expect, it } from "vitest";
import { parseTile } from "@mahjong/rules-engine";
import { evidenceIndices } from "./winningPattern";

describe("evidenceIndices", () => {
  it("matches each evidence tile to one physical copy", () => {
    const tiles = ["1w", "1w", "1w", "2w", "3w"].map(parseTile);
    expect([...evidenceIndices(tiles, ["1w", "2w", "3w"].map(parseTile))]).toEqual([0, 3, 4]);
  });

  it("ignores evidence absent from the displayed tiles", () => {
    expect(evidenceIndices([parseTile("zhong")], [parseTile("fa")]).size).toBe(0);
  });
});
