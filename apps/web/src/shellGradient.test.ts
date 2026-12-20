import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shellGradientCss } from "./shellGradient";

describe("shell gradient", () => {
  it("matches the app background in App.css, so ambient tile covers blend in", () => {
    const css = readFileSync(new URL("./App.css", import.meta.url), "utf-8");
    const appShell = css.match(/\.app-shell \{[^}]*?background: ([^;]+);/);
    expect(appShell?.[1]).toBe(shellGradientCss());
  });
});
