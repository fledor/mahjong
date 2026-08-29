import type { Ruleset, WenzhouRules } from "@mahjong/rules-engine";

export interface MatchConfig {
  ruleset: Ruleset;
  minFan: number;
  useFlowers: boolean;
  noFlowersBonus: boolean;
  gameLengthRounds: number;
  consecutiveDealerBonus: boolean;
  timersEnabled: boolean;
  timeBankSeconds: number;
  timeBankIncrementSeconds: number;
  wenzhouRules: WenzhouRules;
}
