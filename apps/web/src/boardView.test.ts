import { applyAction, buildFullWall, createGame, parseTile, type GameState, type TileId } from "@mahjong/rules-engine";
import { describe, expect, it } from "vitest";
import { boardView } from "./boardView";

const tiles = (list: string) => list.split(" ").map(parseTile);

/* The dealer holds a complete hand on the first draw. */
function zimoGame(): GameState {
  const hand: TileId[] = tiles("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w");
  const draw = parseTile("9w");
  const pool = buildFullWall(true);
  for (const tile of [...hand, draw]) pool.splice(pool.indexOf(tile), 1);
  const botHands = pool.splice(0, 39);
  const game = createGame({ wall: [...hand, ...botHands, draw, ...pool], ruleset: "hongkong", useFlowers: true });
  return applyAction(game, 0, { type: "draw" });
}

describe("declining a zimo", () => {
  it("offers Pass beside Zimo and keeps discarding available", () => {
    const view = boardView(zimoGame(), 0);
    expect(view.canZimo).toBe(true);
    expect(view.canPassSelf).toBe(true);
    expect(view.legalDiscards?.size).toBeGreaterThan(0);
  });

  it("hides the self-draw options once passed, leaving discards", () => {
    const view = boardView(zimoGame(), 0, true);
    expect(view.canZimo).toBe(false);
    expect(view.canPassSelf).toBe(false);
    expect(view.hasOptions).toBe(false);
    expect(view.legalDiscards?.size).toBeGreaterThan(0);
  });
});
