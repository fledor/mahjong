import { describe, expect, it } from "vitest";
import { botLevelInfo } from "./referenceData";

describe("bot level help", () => {
  it("describes expert bots only where the ruleset offers them", () => {
    expect(botLevelInfo("hongkong").description).toContain("Expert bots");
    for (const ruleset of ["wenzhou", "mcr", "classical"] as const) {
      expect(botLevelInfo(ruleset).description).not.toContain("Expert");
      expect(botLevelInfo(ruleset).description).toContain("Hard bots");
    }
  });
});
