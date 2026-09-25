import { SIMPLIFIED_WENZHOU_RULES, type GameState, type Ruleset, type WenzhouRules } from "@mahjong/rules-engine";

/* Shared match settings. gameLengthRounds is enforced by the solo client or multiplayer server
 * after a hand ends. */
export interface MatchConfig {
  ruleset: Ruleset;
  minFan: number;
  useFlowers: boolean;
  noFlowersBonus: boolean;
  halfSpicy: boolean;
  gameLengthRounds: number;
  consecutiveDealerBonus: boolean;
  fanCap: number;
  timersEnabled: boolean;
  timeBankSeconds: number;
  timeBankIncrementSeconds: number;
  wenzhouRules: WenzhouRules;
}

export const DEFAULT_MATCH_CONFIG: MatchConfig = {
  ruleset: "hongkong",
  minFan: 3,
  useFlowers: true,
  noFlowersBonus: false,
  halfSpicy: false,
  gameLengthRounds: 4,
  consecutiveDealerBonus: false,
  fanCap: 10,
  timersEnabled: true,
  timeBankSeconds: 20,
  timeBankIncrementSeconds: 3,
  wenzhouRules: SIMPLIFIED_WENZHOU_RULES,
};

export function matchIsOver(
  game: Pick<GameState, "phase" | "roundsCompleted">,
  gameLengthRounds: number,
): boolean {
  return (
    gameLengthRounds > 0 &&
    (game.phase === "won" || game.phase === "draw-game") &&
    game.roundsCompleted >= gameLengthRounds
  );
}
