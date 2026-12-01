import { CANONICAL_OPTIONS, SETTING_INFO, botLevelInfo, type PatternInfo } from "./referenceData";
import { BOT_LEVELS, type BotLevel } from "@mahjong/rules-engine";
import { defaultMatchConfig, type MatchConfig } from "@mahjong/protocol";

/* Slider positions use an ordered list because Endless has the config value zero. */
/* Use compact labels beside sliders and full labels in summaries. */
export const GAME_LENGTH_OPTIONS: { value: number; label: string; shortLabel: string }[] = [
  { value: 1, label: "1 round", shortLabel: "1" },
  { value: 2, label: "2 rounds", shortLabel: "2" },
  { value: 4, label: "4 rounds (full game)", shortLabel: "4" },
  { value: 8, label: "8 rounds", shortLabel: "8" },
  { value: 0, label: "Endless", shortLabel: "Endless" },
];

export function gameLengthIndex(value: number): number {
  const i = GAME_LENGTH_OPTIONS.findIndex((o) => o.value === value);
  return i === -1 ? 0 : i;
}

export const BOT_LEVEL_LABELS: Record<BotLevel, string> = { easy: "Easy", medium: "Medium", hard: "Hard", expert: "Expert" };

export function botLevelIndex(value: BotLevel): number {
  return BOT_LEVELS.indexOf(value);
}

export interface ConfigSummaryEntry {
  label: string;
  info?: PatternInfo;
}

// Shared by summarizeConfig and the settings tooltip, which also shows each explanation.
export function configSummaryEntries(config: MatchConfig, isOnline?: boolean): ConfigSummaryEntry[] {
  const entries: ConfigSummaryEntry[] = [];
  const defaults = defaultMatchConfig(config.ruleset);
  // Omit settings that are inert for the selected ruleset.
  if (config.ruleset === "hongkong") {
    if (config.minFan !== defaults.minFan) entries.push({ label: `min fan ${config.minFan}`, info: SETTING_INFO.minFan });
    if (!config.useFlowers) entries.push({ label: "no flowers", info: SETTING_INFO.flowers });
    if (config.useFlowers && config.noFlowersBonus) entries.push({ label: "no-flowers bonus", info: SETTING_INFO.noFlowersBonus });
    if (config.halfSpicy) entries.push({ label: "half spicy", info: SETTING_INFO.halfSpicy });
    if (config.consecutiveDealerBonus) entries.push({ label: "連莊 bonus", info: SETTING_INFO.consecutiveDealerBonus });
    if (config.fanCap !== defaults.fanCap) {
      entries.push({ label: `${config.fanCap}-fan cap`, info: SETTING_INFO.fanCap });
    }
  } else if (config.ruleset === "classical") {
    if (config.classicalLimit !== defaults.classicalLimit) entries.push({ label: `${config.classicalLimit} limit`, info: SETTING_INFO.classicalLimit });
  } else if (config.ruleset === "wenzhou") {
    if (config.wenzhouRules.allowWildcardGangUpgrade && !config.wenzhouRules.noWildcardClaims) entries.push({ label: "joker gang promotion", info: SETTING_INFO.allowWildcardGangUpgrade });
    const active = CANONICAL_OPTIONS.filter((option) => config.wenzhouRules[option]).length;
    if (active === CANONICAL_OPTIONS.length) entries.push({ label: "canonical rules" });
    else if (active > 0) entries.push({ label: `${active}/${CANONICAL_OPTIONS.length} canonical rules` });
  }
  const lengthIndex = gameLengthIndex(config.gameLengthRounds);
  if (config.gameLengthRounds !== defaults.gameLengthRounds) {
    entries.push({ label: GAME_LENGTH_OPTIONS[lengthIndex]!.label.toLowerCase(), info: SETTING_INFO.gameLength });
  }
  if (config.botLevel !== defaults.botLevel) entries.push({ label: `${config.botLevel} bots`, info: botLevelInfo(config.ruleset) });
  if (isOnline) {
    if (!config.timersEnabled) {
      entries.push({ label: "no timer", info: SETTING_INFO.timersEnabled });
    } else {
      if (config.timeBankSeconds !== defaults.timeBankSeconds) entries.push({ label: `${config.timeBankSeconds}s bank`, info: SETTING_INFO.timeBank });
      if (config.timeBankIncrementSeconds !== defaults.timeBankIncrementSeconds) {
        entries.push({ label: `+${config.timeBankIncrementSeconds}s/turn`, info: SETTING_INFO.timeBankIncrement });
      }
    }
  }
  return entries;
}

export function summarizeConfig(config: MatchConfig, isOnline?: boolean): string {
  const entries = configSummaryEntries(config, isOnline);
  return entries.length > 0 ? entries.map((e) => e.label).join(" · ") : "default settings";
}
