import type { Ruleset } from "./state.js";

export const BOT_LEVELS = ["easy", "medium", "hard", "expert"] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
export const DEFAULT_BOT_LEVEL: BotLevel = "hard";

/* Rulesets with an expert level. */
const EXPERT_RULESETS: readonly Ruleset[] = ["hongkong"];

/* The levels a match of `ruleset` offers, weakest first. */
export function botLevelsFor(ruleset: Ruleset): readonly BotLevel[] {
  return EXPERT_RULESETS.includes(ruleset) ? BOT_LEVELS : BOT_LEVELS.filter((level) => level !== "expert");
}

/* `level` if the ruleset offers it, else the strongest level it does. */
export function clampBotLevel(ruleset: Ruleset, level: BotLevel): BotLevel {
  const levels = botLevelsFor(ruleset);
  return levels.includes(level) ? level : levels[levels.length - 1]!;
}

export function isBotLevel(value: unknown): value is BotLevel {
  return (BOT_LEVELS as readonly unknown[]).includes(value);
}

/* How a bot deliberately plays below its best. */
export interface BotNoise {
  /* Chance that a discard is not the best one. */
  mistakeRate: number;
  /* A mistake picks among this many next-best discards. */
  mistakeDepth: number;
  /* Chance that a worthwhile claim is passed. */
  claimMissRate: number;
}

export const NO_NOISE: BotNoise = { mistakeRate: 0, mistakeDepth: 0, claimMissRate: 0 };

/* MCR has one evaluation, so its levels differ only in noise. */
export const MCR_NOISE: Record<BotLevel, BotNoise> = {
  easy: { mistakeRate: 0.35, mistakeDepth: 4, claimMissRate: 0.3 },
  medium: { mistakeRate: 0.12, mistakeDepth: 3, claimMissRate: 0.1 },
  hard: NO_NOISE,
  expert: NO_NOISE,
};
