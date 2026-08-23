import { describe, expect, it } from "vitest";
import { cornerLabel } from "./tileLabel";

describe("cornerLabel", () => {
  it("returns the rank as a string for suited tiles", () => {
    expect(cornerLabel("c", 5, "")).toBe("5");
    expect(cornerLabel("b", 9, "")).toBe("9");
    expect(cornerLabel("p", 1, "")).toBe("1");
  });

  it("maps winds to their Latin initial", () => {
    expect(cornerLabel("h", 0, "東")).toBe("E");
    expect(cornerLabel("h", 0, "南")).toBe("S");
    expect(cornerLabel("h", 0, "西")).toBe("W");
    expect(cornerLabel("h", 0, "北")).toBe("N");
  });

  it("maps dragons to their Latin initial, deliberately colliding West/White on W", () => {
    expect(cornerLabel("h", 0, "中")).toBe("R");
    expect(cornerLabel("h", 0, "發")).toBe("G");
    expect(cornerLabel("h", 0, "白")).toBe("W");
  });

  it("returns null for an honor character it doesn't recognize (e.g. a flower)", () => {
    expect(cornerLabel("h", 0, "春")).toBeNull();
  });
});
