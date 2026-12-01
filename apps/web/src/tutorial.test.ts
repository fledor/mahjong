import { applyAction, autoActingSeats, classicalSettlement, canCompleteWenzhouHand, fullHandCounts, getLegalActions, prospectiveMcrScore, scoreMcrWinner, scoreWinner, type GameState, type Seat } from "@mahjong/rules-engine";
import { describe, expect, it } from "vitest";
import { forLayout, matchesTutorialStep, playerMustAct, tutorialBotAction, type TutorialScript } from "./tutorial";
import { HONGKONG_TUTORIAL, TUTORIAL_MIN_FAN } from "./tutorials/hongkong";
import { CLASSICAL_TUTORIAL } from "./tutorials/classical";
import { MCR_TUTORIAL } from "./tutorials/mcr";
import { WENZHOU_TUTORIAL } from "./tutorials/wenzhou";

function runBots(game: GameState): GameState {
  let steps = 0;
  while (!playerMustAct(game, 0) && game.phase !== "won" && game.phase !== "draw-game") {
    const seat = autoActingSeats(game, (s) => s !== 0)[0] as Seat;
    game = applyAction(game, seat, tutorialBotAction(game));
    if (++steps > 100) throw new Error("bots did not hand the turn back");
  }
  return game;
}

describe("Hong Kong tutorial script", () => {
  it("opens on the player's discard with the flower already replaced", () => {
    const game = HONGKONG_TUTORIAL.createGame();
    expect(game.phase).toBe("discard");
    expect(game.current).toBe(0);
    expect(game.players[0]!.flowers).toEqual([38]);
  });

  it("offers each expected action exactly when its step is reached and ends in a qualifying win", () => {
    let game = HONGKONG_TUTORIAL.createGame();
    for (const step of HONGKONG_TUTORIAL.steps) {
      if (!step.expect || step.expect.type === "labels") continue;
      game = runBots(game);
      const matching = getLegalActions(game, 0).filter((action) => matchesTutorialStep(step, action));
      expect(matching, forLayout(step.text, "desktop")).toHaveLength(1);
      game = applyAction(game, 0, matching[0]!);
    }
    expect(game.phase).toBe("won");
    expect(game.win).toMatchObject({ seat: 0, type: "hu" });
    const score = scoreWinner(game)!;
    expect(score.fan).toBeGreaterThanOrEqual(TUTORIAL_MIN_FAN);
    expect(score.entries.map((entry) => entry.name)).toEqual(expect.arrayContaining(["Mixed One Suit", "Flower"]));
  });
});

/* Plays the script up to its last expected action and returns that state with the step's actions. */
function replayToLastAction(script: TutorialScript): GameState {
  let game = script.createGame();
  const actionSteps = script.steps.filter((step) => step.expect && step.expect.type !== "labels");
  actionSteps.forEach((step, index) => {
    game = runBots(game);
    const matching = getLegalActions(game, 0).filter((action) => matchesTutorialStep(step, action));
    expect(matching, forLayout(step.text, "desktop")).toHaveLength(1);
    if (index < actionSteps.length - 1) game = applyAction(game, 0, matching[0]!);
  });
  return game;
}

describe("Wenzhou tutorial script", () => {
  it("opens on the player's discard with the joker revealed and no flowers", () => {
    const game = WENZHOU_TUTORIAL.createGame();
    expect(game.phase).toBe("discard");
    expect(game.current).toBe(0);
    expect(game.ruleset === "wenzhou" && game.wenzhou.jokerTile).toBe(13);
    expect(game.players[0]!.flowers).toEqual([]);
    expect(game.ruleset === "wenzhou" && game.wenzhou.rules.simplified).toBe(true);
  });

  it("offers each expected action exactly when its step is reached and ends in a win", () => {
    let game = WENZHOU_TUTORIAL.createGame();
    for (const step of WENZHOU_TUTORIAL.steps) {
      if (!step.expect || step.expect.type === "labels") continue;
      game = runBots(game);
      const matching = getLegalActions(game, 0).filter((action) => matchesTutorialStep(step, action));
      expect(matching, forLayout(step.text, "desktop")).toHaveLength(1);
      game = applyAction(game, 0, matching[0]!);
    }
    expect(game.phase).toBe("won");
    expect(game.win).toMatchObject({ seat: 0, type: "hu" });
  });

  it("waits on the tiles the script names", () => {
    const game = replayToLastAction(WENZHOU_TUTORIAL);
    if (game.ruleset !== "wenzhou") throw new Error("expected Wenzhou");
    const player = game.players[0]!;
    const winsWith = (tile: number) => {
      const counts = Array.from(fullHandCounts({ ...player, melds: [] }));
      counts[tile]!++;
      return canCompleteWenzhouHand(counts, 5 - player.melds.length, game.wenzhou.jokerTile);
    };
    const tong = (rank: number) => 17 + rank;
    const wan = (rank: number) => rank - 1;
    expect([tong(2), tong(5), wan(6), wan(9)].map(winsWith)).toEqual([true, true, true, true]);
    expect(winsWith(tong(9))).toBe(false);
  });
});

describe("MCR tutorial script", () => {
  it("opens on the player's flower replacement", () => {
    const game = MCR_TUTORIAL.createGame();
    expect(game.phase).toBe("flower");
    expect(getLegalActions(game, 0).map((action) => action.type)).toEqual(["replace-flower", "discard-flower"]);
  });

  it("offers each expected action exactly when its step is reached", () => {
    let game = MCR_TUTORIAL.createGame();
    for (const step of MCR_TUTORIAL.steps) {
      if (!step.expect || step.expect.type === "labels") continue;
      game = runBots(game);
      const matching = getLegalActions(game, 0).filter((action) => matchesTutorialStep(step, action));
      expect(matching, forLayout(step.text, "desktop")).toHaveLength(1);
      game = applyAction(game, 0, matching[0]!);
    }
    expect(game.phase).toBe("won");
    expect(game.win).toMatchObject({ seat: 0, type: "hu", discarder: 1 });
    const score = scoreMcrWinner(game)!;
    expect(score.canWin).toBe(true);
    expect(score.qualifyingPoints).toBe(8);
    expect(score.flowerPoints).toBe(1);
    expect(score.entries.map((entry) => entry.name)).toEqual(expect.arrayContaining(["Half Flush", "Dragon Peng", "Flower Tiles"]));
  });

  it("draws a complete hand that falls short of 8 points before the winning wait", () => {
    let game = MCR_TUTORIAL.createGame();
    for (const step of MCR_TUTORIAL.steps) {
      if (!step.expect || step.expect.type === "labels") continue;
      game = runBots(game);
      if (step.expect.type === "discard" && game.drewThisTurn && game.lastDraw === 7) {
        const drawn = prospectiveMcrScore(game, 0, game.players[0]!, true, game.lastDraw)!;
        expect(drawn.qualifyingPoints).toBe(7);
        expect(drawn.canWin).toBe(false);
        expect(getLegalActions(game, 0).some((action) => action.type === "zimo")).toBe(false);
        return;
      }
      game = applyAction(game, 0, getLegalActions(game, 0).find((action) => matchesTutorialStep(step, action))!);
    }
    throw new Error("the script never reached the 7-point draw");
  });
});

describe("classical tutorial script", () => {
  it("opens on the player's discard with the spring replaced from the live wall", () => {
    const game = CLASSICAL_TUTORIAL.createGame();
    expect(game).toMatchObject({ phase: "discard", current: 0 });
    expect(game.players[0]!.flowers).toEqual([34]);
    expect(game.ruleset === "classical" && game.classical.deadWallDraws).toBe(0);
  });

  it("offers each expected action at its step and settles the hand the script describes", () => {
    let game = CLASSICAL_TUTORIAL.createGame();
    for (const step of CLASSICAL_TUTORIAL.steps) {
      if (!step.expect || step.expect.type === "labels") continue;
      game = runBots(game);
      const matching = getLegalActions(game, 0).filter((action) => matchesTutorialStep(step, action));
      expect(matching, forLayout(step.text, "desktop")).toHaveLength(1);
      game = applyAction(game, 0, matching[0]!);
    }
    expect(game.win).toMatchObject({ seat: 0, type: "hu", discarder: 3 });
    const settlement = classicalSettlement(game)!;
    expect(settlement.hands.map((hand) => hand.total)).toEqual([80, 0, 16, 2]);
    expect(settlement.hands[0]).toMatchObject({ points: 40, doubles: 1 });
    expect(settlement.deltas).toEqual([480, -178, -130, -172]);
  });
});
