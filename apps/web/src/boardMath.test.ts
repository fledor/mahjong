import { describe, expect, it } from "vitest";
import { DISCARD_TILE_H, DISCARD_TILE_W, discardTilePosition } from "./boardMath";

describe("discardTilePosition", () => {
  it("fills row 1 left to right (capacity 6)", () => {
    expect(discardTilePosition(0)).toEqual({ x: 0, y: 0 });
    expect(discardTilePosition(1)).toEqual({ x: DISCARD_TILE_W + 3, y: 0 });
    expect(discardTilePosition(5)).toEqual({ x: 5 * (DISCARD_TILE_W + 3), y: 0 });
  });

  it("wraps to row 2 after row 1's capacity (index 6)", () => {
    expect(discardTilePosition(6)).toEqual({ x: 0, y: DISCARD_TILE_H + 3 });
  });

  it("wraps to row 3 after row 1+2's combined capacity (index 14)", () => {
    // row 1 = 6, row 2 = 8, so index 14 is the first tile of row 3.
    expect(discardTilePosition(14)).toEqual({ x: 0, y: 2 * (DISCARD_TILE_H + 3) });
  });

  it("keeps extending row 3 rightward past its own nominal capacity", () => {
    // Row 3 (capacity 10) starts at index 14; index 25 is 11 tiles into it.
    expect(discardTilePosition(25)).toEqual({ x: 11 * (DISCARD_TILE_W + 3), y: 2 * (DISCARD_TILE_H + 3) });
  });
});
