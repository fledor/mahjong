import { describe, expect, it } from "vitest";
import { createGame, parseTile, type GameState } from "@mahjong/rules-engine";
import { winningPatternIndices } from "./winningPattern";

function won(tokens: string[]): { game: GameState; tiles: number[] } {
  const game = createGame({ useFlowers: false });
  const tiles = tokens.map(parseTile).sort((a, b) => a - b);
  game.winner = 0;
  game.winnerType = "zimo";
  game.players[0]!.concealed = new Uint8Array(34);
  for (const tile of tiles) game.players[0]!.concealed[tile]!++;
  return { game, tiles };
}

describe("winningPatternIndices", () => {
  it("highlights all pengs and leaves the pair grey", () => {
    const { game, tiles } = won(["1w", "1w", "1w", "2w", "2w", "2w", "3w", "3w", "3w", "zhong", "zhong", "zhong", "9o", "9o"]);
    const highlighted = winningPatternIndices(game, "All Pengs", tiles);
    expect(highlighted.size).toBe(12);
    expect(tiles.filter((_, i) => !highlighted.has(i))).toEqual([parseTile("9o"), parseTile("9o")]);
  });

  it("distinguishes pair copies from the same tile in a chi", () => {
    const { game, tiles } = won(["1w", "2w", "3w", "1w", "1w", "4t", "5t", "6t", "1o", "2o", "3o", "7o", "8o", "9o"]);
    const highlighted = winningPatternIndices(game, "All Chi", tiles);
    expect(highlighted.size).toBe(12);
    expect(tiles.filter((_, i) => !highlighted.has(i))).toEqual([parseTile("1w"), parseTile("1w")]);
  });

  it("highlights only one physical winning tile for self-draw", () => {
    const { game, tiles } = won(["zhong", "zhong", "zhong"]);
    game.winningTile = parseTile("zhong");
    expect(winningPatternIndices(game, "Zimo (self-draw)", tiles).size).toBe(1);
  });

  it("highlights only the named dragon", () => {
    const { game, tiles } = won(["zhong", "zhong", "zhong", "fa", "fa", "fa"]);
    const highlighted = winningPatternIndices(game, "Red Dragon", tiles);
    expect(tiles.filter((_, i) => highlighted.has(i))).toEqual(Array(3).fill(parseTile("zhong")));
  });
});
