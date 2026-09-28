import { applyAction, autoActingSeats, getLegalActions, scoreWinner, type GameState, type Seat } from "@mahjong/rules-engine";
import { describe, expect, it } from "vitest";
import { TUTORIAL_MIN_FAN, TUTORIAL_STEPS, createTutorialGame, forLayout, matchesTutorialStep, playerMustAct, tutorialBotAction } from "./tutorial";

function runBots(game: GameState): GameState {
  let steps = 0;
  while (!playerMustAct(game, 0) && game.phase !== "won" && game.phase !== "draw-game") {
    const seat = autoActingSeats(game, (s) => s !== 0)[0] as Seat;
    game = applyAction(game, seat, tutorialBotAction(game));
    if (++steps > 100) throw new Error("bots did not hand the turn back");
  }
  return game;
}

describe("tutorial script", () => {
  it("opens on the player's discard with the flower already replaced", () => {
    const game = createTutorialGame();
    expect(game.phase).toBe("discard");
    expect(game.current).toBe(0);
    expect(game.players[0]!.flowers).toEqual([38]);
  });

  it("offers each expected action exactly when its step is reached and ends in a qualifying win", () => {
    let game = createTutorialGame();
    for (const step of TUTORIAL_STEPS) {
      if (!step.expect || step.expect.type === "labels") continue;
      game = runBots(game);
      const matching = getLegalActions(game, 0).filter((action) => matchesTutorialStep(step, action));
      expect(matching, forLayout(step.text, "desktop")).toHaveLength(1);
      game = applyAction(game, 0, matching[0]!);
    }
    expect(game.phase).toBe("won");
    expect(game.winner).toBe(0);
    expect(game.winnerType).toBe("hu");
    const score = scoreWinner(game)!;
    expect(score.fan).toBeGreaterThanOrEqual(TUTORIAL_MIN_FAN);
    expect(score.entries.map((entry) => entry.name)).toEqual(expect.arrayContaining(["Mixed One Suit", "Flower"]));
  });
});
