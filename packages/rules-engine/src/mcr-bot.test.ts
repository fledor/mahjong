import { expect, it } from "vitest";
import { createGame, getLegalActions, applyAction, type GameState } from "./index.js";
import { autoAction, autoActingSeats } from "./bot.js";
import { scoreMcrWinner } from "./mcr-game.js";
import { mcrShanten } from "./mcr-bot.js";
import { parseHand } from "./tiles.js";

function physicalCounts(game: GameState): number[] {
  const counts = Array<number>(42).fill(0);
  for (const tile of game.wall.slice(game.wallIndex, game.wall.length - game.replacementDraws)) counts[tile]!++;
  for (const player of game.players) {
    player.concealed.forEach((n, tile) => { counts[tile]! += n; });
    for (const tile of [...player.discards, ...player.flowers, ...player.melds.flatMap(meld => meld.tiles)]) counts[tile]!++;
  }
  if (game.pendingFlower != null) counts[game.pendingFlower]!++;
  if (game.pendingGang) counts[game.pendingGang.addedTile]!++;
  return counts;
}

it("counts four identical concealed tiles as two pairs for MCR distance", () => {
  const player = createGame().players[0]!;
  player.concealed = parseHand("1w 1w 1w 1w 3w 3w 5t 5t 7o 7o dong dong bei");
  expect(mcrShanten(player)).toBe(0);
});

it.each([1, 2, 3, 4, 5, 6, 7, 8])("completes seeded MCR game %s with legal qualified wins and conserved tiles", seed => {
  let game = createGame({ ruleset: "mcr", seed });
  const original = physicalCounts(game);
  expect(original).toEqual([...Array(34).fill(4), ...Array(8).fill(1)]);
  for (let turn = 0; turn < 1000 && game.phase !== "won" && game.phase !== "draw-game"; turn++) {
    const seat = autoActingSeats(game, () => true)[0]!;
    expect(seat).toBeDefined();
    const action = autoAction(game, seat);
    expect(getLegalActions(game, seat)).toContainEqual(action);
    game = applyAction(game, seat, action);
    expect(physicalCounts(game)).toEqual(original);
  }
  expect(["won", "draw-game"]).toContain(game.phase);
  if (game.phase === "won") expect(scoreMcrWinner(game)?.canWin).toBe(true);
});
