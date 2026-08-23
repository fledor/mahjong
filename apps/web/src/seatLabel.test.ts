import { describe, expect, it } from "vitest";
import { seatLabel } from "./seatLabel";

describe("seatLabel", () => {
  it("labels the dealer seat Dong (East)", () => {
    expect(seatLabel(1, 1)).toBe("Dong");
  });

  it("labels seats in turn order relative to the dealer, not by physical seat", () => {
    expect(seatLabel(2, 1)).toBe("Nan");
    expect(seatLabel(3, 1)).toBe("Xi");
    expect(seatLabel(0, 1)).toBe("Bei");
  });

  it("gives every seat a different wind for a given dealer", () => {
    const dealer = 2;
    const labels = new Set([0, 1, 2, 3].map((seat) => seatLabel(seat as 0 | 1 | 2 | 3, dealer)));
    expect(labels.size).toBe(4);
  });
});
