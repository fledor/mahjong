import type { GameState } from "@mahjong/rules-engine";
import { WENZHOU_RULE_GROUPS } from "./referenceData";

export interface ReferenceTopic {
  key: string;
  title: string;
}

/* The first topic: fan values, MCR or classical patterns, or Wenzhou's jokers. */
export function primaryTopic(game: GameState): ReferenceTopic {
  switch (game.ruleset) {
    case "wenzhou":
      return { key: "joker", title: "JOKER & CAISHEN" };
    case "mcr":
    case "classical":
      return { key: "fan", title: "SCORING PATTERNS" };
    case "hongkong":
      return { key: "fan", title: "FAN VALUES" };
  }
}

/* One topic per group of enabled canonical Wenzhou options. */
export function ruleGroupTopics(game: GameState): ReferenceTopic[] {
  if (game.ruleset !== "wenzhou") return [];
  const { rules } = game.wenzhou;
  return WENZHOU_RULE_GROUPS.filter((group) => group.options.some((option) => rules[option])).map((group) => ({
    key: group.groupKey,
    title: group.title,
  }));
}

export const TURN_ORDER_TOPIC: ReferenceTopic = { key: "turnOrder", title: "TURN ORDER & SCORING" };

export function referenceTopicList(game: GameState): ReferenceTopic[] {
  return [primaryTopic(game), ...ruleGroupTopics(game), TURN_ORDER_TOPIC];
}
