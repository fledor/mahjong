import type { Ruleset } from "@mahjong/rules-engine";

export interface RulesetInfo {
  id: Ruleset;
  name: string;
  descriptor: string;
  blurb: string;
}

export const RULESETS: RulesetInfo[] = [
  {
    id: "hongkong",
    name: "Hong Kong",
    descriptor: "Classic & Fast",
    blurb: "The traditional Hong Kong ruleset. Fast hands, easy to win. Most widely played.",
  },
  {
    id: "wenzhou",
    name: "Wenzhou",
    descriptor: "Simple & Unique",
    blurb: "Plays with a joker tile and 17-tile hands instead of 14. No fan requirement — first complete hand wins.",
  },
  {
    id: "classical",
    name: "Classical",
    descriptor: "Traditional & Social",
    blurb: "The classical Chinese game by German Mah-Jongg League rules. Every hand scores, and the losers settle with each other too.",
  },
  {
    id: "mcr",
    name: "MCR",
    descriptor: "Official & Complex",
    blurb: "The competitive international ruleset. 81 scoring patterns; eight points required before flowers.",
  },
];

export const RULESET_LABEL = Object.fromEntries(RULESETS.map((r) => [r.id, r.name.toUpperCase()])) as Record<Ruleset, string>;
