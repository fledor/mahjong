import { DEFAULT_BOT_LEVEL, DEFAULT_CLASSICAL_LIMIT, clampBotLevel, isBotLevel, isClassicalLimit, nextHandConfig, SIMPLIFIED_WENZHOU_RULES, type BotLevel, type ClassicalLimit, type GameState, type Ruleset, type WenzhouRules } from "@mahjong/rules-engine";

/* Shared match settings. gameLengthRounds is enforced by the solo client or multiplayer server
 * after a hand ends. */
export interface MatchConfig {
  ruleset: Ruleset;
  /* Hong Kong only; MCR fixes it at eight. */
  minFan: number;
  useFlowers: boolean;
  noFlowersBonus: boolean;
  /* 半辣: see `fanToPoints`. Hong Kong only. */
  halfSpicy: boolean;
  /* Wind rounds before the match ends; 0 is endless. */
  gameLengthRounds: number;
  /* 連莊: one fan per prior consecutive dealer retention. Hong Kong only. */
  consecutiveDealerBonus: boolean;
  /* Payments cap at 2 ** fanCap: one of 5, 8, 10 or 13. Hong Kong only. */
  fanCap: number;
  /* Online decision clocks reset each hand; every completed decision, including a timeout,
   * credits the increment. Bots keep playing when clocks are off. */
  timersEnabled: boolean;
  timeBankSeconds: number;
  timeBankIncrementSeconds: number;
  /* Strength of the bots in solo play and of the bot-controlled seats in an online room. */
  botLevel: BotLevel;
  /* Wenzhou only. */
  wenzhouRules: WenzhouRules;
  /* Classical only: the most a hand can score. */
  classicalLimit: ClassicalLimit;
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
  botLevel: DEFAULT_BOT_LEVEL,
  wenzhouRules: SIMPLIFIED_WENZHOU_RULES,
  classicalLimit: DEFAULT_CLASSICAL_LIMIT,
};

/* Defaults for a newly chosen ruleset. Wenzhou's larger hand gets a longer decision clock. */
export function defaultMatchConfig(ruleset: Ruleset): MatchConfig {
  const clock = ruleset === "wenzhou" ? { timeBankSeconds: 30, timeBankIncrementSeconds: 5 } : {};
  return normalizeMatchConfig({ ...DEFAULT_MATCH_CONFIG, ...clock, ruleset });
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInteger = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const BOOLEAN_SETTINGS = ["useFlowers", "noFlowersBonus", "halfSpicy", "consecutiveDealerBonus", "timersEnabled"] as const;

export function isMatchConfig(v: unknown): v is MatchConfig {
  return isObject(v) &&
    (v.ruleset === "hongkong" || v.ruleset === "wenzhou" || v.ruleset === "mcr" || v.ruleset === "classical") &&
    isInteger(v.minFan, 0, v.ruleset === "mcr" ? 8 : 5) &&
    isInteger(v.gameLengthRounds, 0, 8) &&
    [5, 8, 10, 13].includes(v.fanCap as number) &&
    isInteger(v.timeBankSeconds, 5, 60) &&
    isInteger(v.timeBankIncrementSeconds, 0, 10) &&
    BOOLEAN_SETTINGS.every((k) => typeof v[k] === "boolean") &&
    (v.botLevel === undefined || isBotLevel(v.botLevel)) &&
    (v.classicalLimit === undefined || isClassicalLimit(v.classicalLimit)) &&
    isObject(v.wenzhouRules) &&
    Object.keys(SIMPLIFIED_WENZHOU_RULES).every((k) => typeof (v.wenzhouRules as Record<string, unknown>)[k] === "boolean");
}

export function matchIsOver(
  game: GameState,
  gameLengthRounds: number,
): boolean {
  return (
    gameLengthRounds > 0 &&
    (game.phase === "won" || game.phase === "draw-game") &&
    (nextHandConfig(game).roundsCompleted ?? game.roundsCompleted) >= gameLengthRounds
  );
}

/* Fill a missing bot level or classical limit, limit the bot level to the ruleset's levels, and fix
 * settings a ruleset does not offer: MCR and classical always use flowers, MCR has its own
 * qualification, classical has none, and Wenzhou never uses flowers. */
export function normalizeMatchConfig(input: MatchConfig): MatchConfig {
  // Saved sessions and older clients predate the bot level and the classical limit, and not every
  // ruleset offers every level.
  const config = {
    ...input,
    botLevel: clampBotLevel(input.ruleset, isBotLevel(input.botLevel) ? input.botLevel : DEFAULT_BOT_LEVEL),
    classicalLimit: isClassicalLimit(input.classicalLimit) ? input.classicalLimit : DEFAULT_CLASSICAL_LIMIT,
  };
  switch (config.ruleset) {
    case "mcr":
      return { ...config, minFan: 8, useFlowers: true, noFlowersBonus: false, halfSpicy: false, consecutiveDealerBonus: false };
    case "wenzhou":
      return { ...config, useFlowers: false, noFlowersBonus: false };
    case "classical":
      return { ...config, minFan: 0, useFlowers: true, noFlowersBonus: false, halfSpicy: false, consecutiveDealerBonus: false };
    case "hongkong":
      return config;
  }
}
