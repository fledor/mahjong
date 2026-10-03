import { describe, expect, it } from "vitest";
import { seatLabel } from "./seats";

describe("seatLabel", () => {
  it("labels the dealer seat East", () => {
    expect(seatLabel(1, 1)).toBe("EAST");
  });

  it("labels seats in turn order relative to the dealer, not by physical seat", () => {
    // Dealer is seat 1: seat 2 is South, seat 3 is West, seat 0 is North.
    expect(seatLabel(2, 1)).toBe("SOUTH");
    expect(seatLabel(3, 1)).toBe("WEST");
    expect(seatLabel(0, 1)).toBe("NORTH");
  });

  it("gives every seat a different wind for a given dealer", () => {
    const dealer = 2;
    const labels = new Set([0, 1, 2, 3].map((seat) => seatLabel(seat as 0 | 1 | 2 | 3, dealer)));
    expect(labels.size).toBe(4);
  });
});
