import { describe, expect, it } from "vitest";
import { applyAction } from "./actions.js";
import { autoAction, autoActingSeats, timeoutAction, type BotOptions } from "./bot.js";
import { BOT_LEVELS } from "./bot-levels.js";
import { visibleTileCounts } from "./bot-support.js";
import { redactGameStateFor } from "./redact.js";
import { createGame } from "./setup.js";
import { CANONICAL_WENZHOU_RULES, SIMPLIFIED_WENZHOU_RULES, type GameConfig, type GameState } from "./state.js";
import { parseTile } from "./tiles.js";

function randomSource(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/* A bot may see only what its player sees. The redacted view hides the wall and every other
 * hand, so a decision that depends on anything else would change between the two states. */
function expectNoPeeking(config: GameConfig, level: (typeof BOT_LEVELS)[number], seed: number): void {
  let game: GameState = createGame({ ...config, seed });
  for (let turn = 0; turn < 600 && game.phase !== "won" && game.phase !== "draw-game"; turn++) {
    const seat = autoActingSeats(game, () => true)[0]!;
    const options = (): BotOptions => ({ level, rng: randomSource(turn + 1) });
    const action = autoAction(game, seat, options());
    expect(autoAction(redactGameStateFor(game, seat), seat, options())).toEqual(action);
    expect(timeoutAction(redactGameStateFor(game, seat), seat)).toEqual(timeoutAction(game, seat));
    game = applyAction(game, seat, action);
  }
}

const RULESETS: [string, GameConfig][] = [
  ["Hong Kong", { ruleset: "hongkong", minFan: 3 }],
  ["Wenzhou simplified", { ruleset: "wenzhou", wenzhouRules: SIMPLIFIED_WENZHOU_RULES }],
  ["Wenzhou canonical", { ruleset: "wenzhou", wenzhouRules: CANONICAL_WENZHOU_RULES }],
  ["MCR", { ruleset: "mcr" }],
  ["classical", { ruleset: "classical" }],
];

describe("bots do not use hidden information", () => {
  for (const [name, config] of RULESETS) {
    for (const level of BOT_LEVELS) {
      it(`${name}, ${level}: decisions are the same on the player's own view`, () => {
        expectNoPeeking(config, level, 3);
      }, 60_000);
    }
  }

  it("counts only the face-up tiles of another seat's concealed gang", () => {
    const game = createGame({ ruleset: "wenzhou", seed: 1, wenzhouRules: SIMPLIFIED_WENZHOU_RULES });
    const five = parseTile("5w");
    const joker = (game as GameState & { ruleset: "wenzhou" }).wenzhou.jokerTile;
    game.players[1]!.melds = [{ kind: "gang", tiles: [five, five, joker, joker], exposed: false }];
    const seen = visibleTileCounts(game, 0, []);
    expect(seen[five]).toBe(game.players.reduce((n, p) => n + p.discards.filter((t) => t === five).length, 0) + 2);
    expect(seen[joker]).toBe(game.players.reduce((n, p) => n + p.discards.filter((t) => t === joker).length, 0));
  });
});
