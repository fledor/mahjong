export const BOT_LEVELS = ["easy", "medium", "hard", "expert"] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];
export const DEFAULT_BOT_LEVEL: BotLevel = "hard";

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
