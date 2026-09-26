import { describe, expect, it } from "vitest";
import { parseHand, parseTile } from "./tiles.js";
import { scoreMcrHand } from "./mcr-scoring.js";
import { MCR_PATTERNS } from "./mcr-patterns.js";
import { MCR_EXAMPLES as cases } from "./mcr-examples.js";
import type { FixedMeld } from "./hand-structure.js";



describe("MCR appendix fixtures", () => {
  it("covers every numbered pattern", () => {
    expect(cases.map(([id]) => id)).toEqual(MCR_PATTERNS.map(([id]) => id));
  });
  it.each(cases)("awards %s", (id, notation, win, context) => {
    const [concealed, ...fixed] = notation.split("/").map(part => part.trim());
    const melds: FixedMeld[] = fixed.map(part => {
      const exposed = !part.startsWith("!");
      const tiles = part.replace("!", "").trim().split(/\s+/).map(parseTile);
      return { kind: tiles.length === 4 ? "gang" : tiles[0] === tiles[1] ? "peng" : "chi", tiles, exposed };
    });
    const winningTile = parseTile(win ?? concealed!.split(" ").at(-1)!);
    const result = scoreMcrHand({ concealed: parseHand(concealed!), melds, context: { winningTile, selfDrawn: false, seatWind: "nan", prevalentWind: "xi", ...context } });
    expect(result?.entries.map(entry => entry.id)).toContain(id);
  });
});

const nearMisses: Record<typeof MCR_PATTERNS[number][0], typeof MCR_PATTERNS[number][0]> = {
  "big-four-winds": "little-four-winds", "big-three-dragons": "little-three-dragons", "all-green": "half-flush",
  "nine-gates": "full-flush", "four-gangs": "three-gangs", "seven-shifted-pairs": "seven-pairs", "thirteen-orphans": "greater-honors-and-knitted-tiles",
  "all-terminals": "all-terminals-and-honors", "little-four-winds": "big-three-winds", "little-three-dragons": "two-dragon-pengs",
  "all-honors": "all-terminals-and-honors", "four-concealed-pengs": "three-concealed-pengs", "pure-terminal-chis": "three-suited-terminal-chis",
  "quadruple-chi": "pure-triple-chi", "four-pure-shifted-pengs": "pure-shifted-pengs", "four-pure-shifted-chis": "pure-shifted-chis",
  "three-gangs": "two-melded-gangs", "all-terminals-and-honors": "outside-hand", "seven-pairs": "pure-straight",
  "greater-honors-and-knitted-tiles": "lesser-honors-and-knitted-tiles", "all-even-pengs": "all-pengs", "full-flush": "half-flush",
  "pure-triple-chi": "mixed-triple-chi", "pure-shifted-pengs": "mixed-shifted-pengs", "upper-tiles": "upper-four",
  "middle-tiles": "all-simples", "lower-tiles": "lower-four", "pure-straight": "mixed-straight",
  "three-suited-terminal-chis": "outside-hand", "pure-shifted-chis": "mixed-shifted-chis", "all-five": "all-simples",
  "triple-peng": "double-peng", "three-concealed-pengs": "two-concealed-pengs", "lesser-honors-and-knitted-tiles": "knitted-straight",
  "knitted-straight": "lesser-honors-and-knitted-tiles", "upper-four": "all-five", "lower-four": "all-five",
  "big-three-winds": "seat-wind", "mixed-straight": "mixed-shifted-chis", "reversible-tiles": "all-simples",
  "mixed-triple-chi": "mixed-double-chi", "mixed-shifted-pengs": "triple-peng", "chicken-hand": "self-drawn",
  "last-tile-draw": "last-tile-claim", "last-tile-claim": "last-tile-draw", "replacement-win": "self-drawn",
  "robbing-gang": "last-tile", "two-concealed-gangs": "two-melded-gangs", "all-pengs": "all-chis",
  "half-flush": "one-voided-suit", "mixed-shifted-chis": "mixed-triple-chi", "all-types": "mixed-straight",
  "melded-hand": "concealed-hand", "two-dragon-pengs": "dragon-peng", "outside-hand": "all-chis",
  "fully-concealed-hand": "concealed-hand", "two-melded-gangs": "melded-gang", "last-tile": "self-drawn",
  "dragon-peng": "seat-wind", "prevalent-wind": "seat-wind", "seat-wind": "prevalent-wind",
  "concealed-hand": "single-wait", "all-chis": "chicken-hand", "tile-hog": "all-chis",
  "double-peng": "mixed-shifted-pengs", "two-concealed-pengs": "concealed-hand", "concealed-gang": "melded-gang",
  "all-simples": "upper-four", "pure-double-chi": "mixed-double-chi", "mixed-double-chi": "pure-double-chi",
  "short-straight": "two-terminal-chis", "two-terminal-chis": "short-straight", "terminal-honor-peng": "all-pengs",
  "melded-gang": "concealed-gang", "one-voided-suit": "all-types", "no-honors": "single-wait",
  "edge-wait": "closed-wait", "closed-wait": "edge-wait", "single-wait": "closed-wait", "self-drawn": "concealed-hand",
  "flower-tiles": "self-drawn",
};

it.each(MCR_PATTERNS)("does not award %s for its near-miss fixture", id => {
  const [, notation, win, context] = cases.find(([key]) => key === nearMisses[id])!;
  const [concealed, ...fixed] = notation.split("/").map(part => part.trim());
  const melds: FixedMeld[] = fixed.map(part => {
    const tiles = part.replace("!", "").trim().split(/\s+/).map(parseTile);
    return { kind: tiles.length === 4 ? "gang" : tiles[0] === tiles[1] ? "peng" : "chi", tiles, exposed: !part.startsWith("!") };
  });
  const result = scoreMcrHand({ concealed: parseHand(concealed!), melds, context: {
    winningTile: parseTile(win ?? concealed!.split(" ").at(-1)!), selfDrawn: false, seatWind: "nan", prevalentWind: "xi", ...context,
  } });
  expect(result).not.toBeNull();
  expect(result!.entries.map(entry => entry.id)).not.toContain(id);
});
