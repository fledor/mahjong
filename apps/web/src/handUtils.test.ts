import { describe, expect, it } from "vitest";
import { orderHand, tilesFromCounts } from "./handUtils";

function counts(...entries: [number, number][]): Uint8Array {
  const arr = new Uint8Array(34);
  for (const [tile, n] of entries) arr[tile] = n;
  return arr;
}

describe("tilesFromCounts", () => {
  it("expands a count array into a flat, sorted tile list", () => {
    expect(tilesFromCounts(counts([0, 2], [5, 1]))).toEqual([0, 0, 5]);
  });

  it("returns an empty list for all-zero counts", () => {
    expect(tilesFromCounts(counts())).toEqual([]);
  });
});

describe("orderHand", () => {
  it("returns the sorted hand with drawnIndex -1 when no tile was just drawn", () => {
    const { tiles, drawnIndex } = orderHand(counts([1, 2], [3, 1]), null);
    expect(tiles).toEqual([1, 1, 3]);
    expect(drawnIndex).toBe(-1);
  });

  it("moves the just-drawn tile to the end and reports its new index", () => {
    const { tiles, drawnIndex } = orderHand(counts([1, 1], [3, 1], [5, 1]), 3);
    expect(tiles).toEqual([1, 5, 3]);
    expect(drawnIndex).toBe(2);
  });

  it("moves only one copy of a duplicated drawn tile, keeping the rest sorted", () => {
    const { tiles, drawnIndex } = orderHand(counts([1, 2], [5, 1]), 1);
    expect(tiles).toEqual([1, 5, 1]);
    expect(drawnIndex).toBe(2);
  });
});
