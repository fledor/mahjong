import { describe, expect, it } from "vitest";
import { MCR_PATTERNS } from "@mahjong/rules-engine";
import { mcrPatternInfo } from "./mcrReferenceData";

describe("MCR reference evidence", () => {
  it("renders every pattern with relevant tiles and a complete example", () => {
    for (const [id] of MCR_PATTERNS) {
      const info = mcrPatternInfo(id);
      expect(info.tiles.length, id).toBeGreaterThan(0);
      expect(info.tiles.length + (info.fillerTiles?.length ?? 0), id).toBeGreaterThanOrEqual(14);
    }
  });
  it.each([
    ["dragon-peng", 3], ["pure-straight", 9], ["tile-hog", 4],
    ["flower-tiles", 1], ["all-green", 14], ["single-wait", 2],
  ] as const)("emphasizes only the evidence for %s", (id, count) => {
    expect(mcrPatternInfo(id).tiles).toHaveLength(count);
  });
});
