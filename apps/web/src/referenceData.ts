import {
  FAN_VALUES as ENGINE_FAN_VALUES,
  FLOWER_HAND,
  LIMIT_HAND_NAMES,
  parseTile,
  type TileId,
  type WenzhouRules,
} from "@mahjong/rules-engine";
/* Reuse engine scoring labels. Dragon Peng summarizes dynamic dragon entries; Flower Hand and
 * Eight Immortals are awarded outside the scoring table. */
const FAN_VALUES: { name: string; fan: number }[] = [
  ...ENGINE_FAN_VALUES,
  FLOWER_HAND,
  { name: "Dragon Peng", fan: 1 },
];

export const FAN_VALUES_SORTED = [...FAN_VALUES].sort((a, b) => a.fan - b.fan);

export const LIMIT_HANDS = [...LIMIT_HAND_NAMES, "Eight Immortals"];

/* Flower and season IDs follow the engine's order and are outside parseTile's shorthand. */
const SEASON_TILE_IDS: TileId[] = [34, 35, 36, 37];

const FLOWER_TILE_IDS: TileId[] = [38, 39, 40, 41];

export const CAISHEN_TILE: TileId = parseTile("bai");

function t(...tokens: string[]): TileId[] {
  return tokens.map(parseTile);
}

/* Three chi melds and a pair complete examples whose defining tiles are a single meld. */
const GENERIC_REST_OF_HAND = t("1w", "2w", "3w", "4t", "5t", "6t", "7o", "8o", "9o", "5w", "5w");

export interface PatternInfo {
  tiles: TileId[];
  fillerTiles?: TileId[];
  description: string;
}

/* Examples are keyed by the engine's display names. Defining tiles stay in color; filler tiles
 * complete the hand. */
export const PATTERN_INFO: Record<string, PatternInfo> = {
  "All One Suit": {
    tiles: t("1w", "2w", "3w", "4w", "5w", "6w", "7w", "8w", "9w", "2w", "2w", "2w", "8w", "8w"),
    description: "Every tile is the same suit — no honors at all.",
  },
  "Small Three Dragons": {
    tiles: t("zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai"),
    fillerTiles: t("1w", "2w", "3w", "4t", "5t", "6t"),
    description: "Two dragon pengs plus a pair of the third dragon.",
  },
  "All Pengs": {
    tiles: t("2w", "2w", "2w", "7o", "7o", "7o", "4w", "4w", "4w", "dong", "dong", "dong"),
    fillerTiles: t("9t", "9t"),
    description: "Every set is a peng or gang — no chi.",
  },
  "Mixed One Suit": {
    // Every tile is constrained (wan or honor, no other suit) — no filler.
    tiles: t("1w", "2w", "3w", "4w", "5w", "6w", "dong", "dong", "dong", "zhong", "zhong", "zhong", "7w", "7w"),
    description: "One suit plus honor tiles (winds and/or dragons).",
  },
  "Flower Hand": {
    tiles: [...SEASON_TILE_IDS, ...FLOWER_TILE_IDS.slice(0, 3)],
    description: "Holding 7 of the 8 flower/season tiles wins when the table minimum is 3 fan or lower.",
  },
  "Complete Seasons": {
    tiles: SEASON_TILE_IDS,
    description: "Collecting all four season tiles (春夏秋冬).",
  },
  "Complete Flowers": {
    tiles: FLOWER_TILE_IDS,
    description: "Collecting all four flower tiles (梅蘭菊竹).",
  },
  "Win by Gang": {
    tiles: t("6w", "6w", "6w", "6w"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "Self-drawing your winning tile as the replacement after declaring a gang.",
  },
  "Zimo (self-draw)": {
    tiles: [],
    description: "Winning by drawing your own winning tile, not by claiming a discard.",
  },
  "Robbing the Gang": {
    tiles: t("9t", "9t", "9t"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "Winning on the tile another player just used to upgrade a peng into a gang.",
  },
  "Win by Last Catch": {
    tiles: [],
    description: "Winning on the very last tile drawn or discarded from the wall.",
  },
  "Fully Concealed Hand": {
    tiles: [],
    description: "No melds were ever exposed — the whole hand stayed concealed until the win.",
  },
  "No Flowers": {
    tiles: [],
    description: "You drew zero flower/season tiles this hand (a house-rule bonus).",
  },
  Flower: {
    tiles: [SEASON_TILE_IDS[0]!],
    description:
      "Each season/flower tile is printed with a fixed number 1-4 (春/梅=1, 夏/蘭=2, 秋/菊=3, 冬/竹=4), matching seat order (East/South/West/North). Holding the one numbered for your own seat: 1 fan each. Any other number scores nothing on its own. All 4 seasons or all 4 flowers is a separate +2 fan bonus.",
  },
  "All Chi": {
    tiles: t("1w", "2w", "3w", "4t", "5t", "6t", "1o", "2o", "3o", "7o", "8o", "9o"),
    fillerTiles: t("5w", "5w"),
    description: "Every set is a chi (run) — no pengs or gangs.",
  },
  "Mixed Orphans": {
    tiles: t("1w", "1w", "1w", "9w", "9w", "9w", "zhong", "zhong", "zhong", "bei", "bei", "bei", "dong", "dong"),
    description: "Every set is a terminal (1/9) or honor tile — mixed suits allowed.",
  },
  "Dragon Peng": {
    tiles: t("zhong", "zhong", "zhong"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "A peng of any one dragon tile.",
  },
  "Seat Wind": {
    tiles: t("nan", "nan", "nan"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "A peng of the wind matching your own seat. Stacks with Prevalent Wind if it's also the round's wind.",
  },
  "Prevalent Wind": {
    tiles: t("dong", "dong", "dong"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "A peng of the round's current prevailing wind. Stacks with Seat Wind if it's also your own.",
  },
  "Heavenly Hand": {
    tiles: [],
    description: "The dealer's hand is already complete after drawing their very first tile, before anyone has discarded.",
  },
  "Earthly Hand": {
    tiles: [],
    description: "A non-dealer wins by claiming the dealer's very first discard.",
  },
  "All Gangs": {
    tiles: t("3w", "3w", "3w", "3w", "7t", "7t", "7t", "7t", "2o", "2o", "2o", "2o", "dong", "dong", "dong", "dong"),
    fillerTiles: t("5o", "5o"),
    description: "Four gangs in one hand.",
  },
  "All Terminals": {
    // Every tile is constrained (1 or 9 of any suit) — no filler.
    tiles: t("1w", "1w", "1w", "9w", "9w", "9w", "1t", "1t", "1t", "9t", "9t", "9t", "1o", "1o"),
    description: "Every tile is a terminal (1 or 9) — no honors, no middle ranks.",
  },
  "All Honors": {
    // Every tile is constrained (a wind or dragon) — no filler.
    tiles: t("dong", "dong", "dong", "zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai", "bai", "nan", "nan"),
    description: "Every tile is a wind or dragon — no suited tiles at all.",
  },
  "Nine Gates": {
    tiles: t("1w", "1w", "1w", "2w", "3w", "4w", "5w", "6w", "7w", "8w", "9w", "9w", "9w"),
    fillerTiles: t("5w"),
    description: "A concealed 1112345678999 in one suit, waiting on any tile 1-9 of it.",
  },
  "Four Concealed Pengs": {
    tiles: t("4w", "4w", "4w", "7t", "7t", "7t", "2o", "2o", "2o", "dong", "dong", "dong"),
    fillerTiles: t("9w", "9w"),
    description: "Self-drawn, fully concealed, and every set is a peng — no gangs.",
  },
  "Great Three Dragons": {
    tiles: t("zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai", "bai"),
    fillerTiles: t("1w", "2w", "3w", "5t", "5t"),
    description: "Pengs of all three dragons.",
  },
  "Great Four Winds": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "bei", "bei", "bei"),
    fillerTiles: t("5o", "5o"),
    description: "Pengs of all four winds.",
  },
  "Small Four Winds": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "bei", "bei"),
    fillerTiles: t("1w", "2w", "3w"),
    description: "Pengs of three winds plus a pair of the fourth.",
  },
  "Thirteen Orphans": {
    tiles: t("1w", "9w", "1t", "9t", "1o", "9o", "dong", "nan", "xi", "bei", "zhong", "fa", "bai"),
    fillerTiles: t("1w"),
    description: "One of every terminal and honor tile, plus a second copy of any one.",
  },
  "Win by Double Gang": {
    tiles: t("8t", "8t", "8t", "8t", "3o", "3o", "3o", "3o"),
    fillerTiles: t("1w", "2w", "3w", "dong", "dong", "dong", "9w", "9w"),
    description: "Self-drawing your winning tile as the replacement after a second consecutive gang.",
  },
  "Eight Immortals": {
    tiles: [...SEASON_TILE_IDS, ...FLOWER_TILE_IDS],
    description: "Holding all 8 flower/season tiles — an automatic win.",
  },
};

export const SETTING_INFO: Record<string, PatternInfo> = {
  minFan: {
    tiles: [],
    description: "Minimum fan needed to declare a win. 3 is the standard Hong Kong old-style threshold.",
  },
  flowers: {
    tiles: [SEASON_TILE_IDS[0]!, FLOWER_TILE_IDS[0]!],
    description:
      "Adds the 8 flower/season tiles (春夏秋冬 梅蘭菊竹), each numbered 1-4 in that fixed printed order. The one numbered for your own seat (East/South/West/North = 1-4) scores 1 fan; any other number scores nothing. All 4 seasons or all 4 flowers is a separate +2 fan bonus.",
  },
  noFlowersBonus: {
    tiles: [],
    description: "House rule: +1 fan for winning without drawing any flower/season tile. Requires Flowers on.",
  },
  gameLength: {
    tiles: [],
    description:
      "Wind rounds in the match, 4 dealer terms each — not 4 hands each, since a dealer keeps dealing on their own win or a draw. 4 rounds (16 terms) is a traditional full game. Endless deals forever, no final standings.",
  },
  consecutiveDealerBonus: {
    tiles: t("dong", "dong", "dong"),
    description: "House rule (連莊): +1 fan per hand the dealer has already retained the deal in a row.",
  },
  halfSpicy: {
    tiles: [],
    description:
      "House rule (半辣): softens how fast points grow. Fan 1-4 double as usual (2, 4, 8, 16); past 4, growth halves to doubling every two fan instead of every one (5=24, 6=32, 7=48, 8=64, ...).",
  },
  fanCap: {
    tiles: [],
    description:
      "Sets the maximum payout to 2^cap points; limit hands always pay this maximum.",
  },
  timersEnabled: {
    tiles: [],
    description: "Turns the time bank on or off. Off means no decision deadline at all — take as long as you want.",
  },
  timeBank: {
    tiles: [],
    description:
      "Each seat's total decision time for the hand, like a chess clock — not a per-turn limit. Resets to full at the start of every hand and can grow to twice the starting time. Every player has unlimited time for their first discard.",
  },
  timeBankIncrement: {
    tiles: [],
    description: "Time added back after each timed bank decision, on time or not, up to twice the starting time.",
  },
  wenzhouSimplified: {
    tiles: [],
    description:
      "This engine's own default: every canonical rule below off. Turning it off switches every canonical rule on at once — each still toggles independently either way.",
  },
  niuPairRestriction: {
    tiles: [],
    description: "牛 (Niu): you can't claim a discard to win if a wildcard completes the pair — must self-draw instead.",
  },
  deadWall: {
    tiles: [],
    description: "留牌 (Pi Shan): the last 16 tiles (8 stacks) are set aside — an exhaustive draw once the rest run out, instead of playing through the whole wall.",
  },
  noDiscardingWildcards: {
    tiles: [],
    description: "A wildcard can never be discarded — unless it's the only tile left in hand to discard at all.",
  },
  allowWildcardGangUpgrade: {
    tiles: [],
    description: "Optional house rule, off in both presets: allows a held joker to promote an exposed peng to a gang. Requires No wildcard claims to be off.",
  },
  noWildcardClaims: {
    tiles: [],
    description:
      "A held wildcard can only complete your own concealed hand, never fund a peng/chi/gang claimed off someone else's discard, or upgrade an exposed peng to a gang.",
  },
  discardPriority: {
    tiles: [],
    description: "Honor tiles (winds/dragons) must be discarded before any suited tile while you still hold one.",
  },
  threeWildcardAutowin: {
    tiles: [],
    description: "Holding 3 physical wildcards in hand at once is an immediate win.",
  },
  scoringTiers: {
    tiles: [],
    description:
      "记盘 (Ji Pan): replaces flat win-count scoring with Soft(1x)/Hard(2x)/Double-Limit(4x) hand multipliers on a dealer-progression base stake (2→4→6→8). Also changes dealer retention: an exhaustive draw with any exposed gang no longer keeps the dealer. Caishen Qian, San Bei, and Maidi/Dingdi all need this on to do anything.",
  },
  caishenQian: {
    tiles: [],
    description:
      "财神钱: every seat holding a physical wildcard collects held × base stake from each other seat once the hand ends, doubled on a Double-Limit win. Needs Scoring Tiers on.",
  },
  maidiDingdi: {
    tiles: [],
    description:
      "买底/顶底: before each hand, the dealer may raise the base stake by one step; any non-dealer may counter, collecting that same step from the dealer if the dealer doesn't win. Needs Scoring Tiers on.",
  },
  sanBei: {
    tiles: [],
    description:
      "三背: The dealer claiming your discard gives you 1 point for a chi or peng and 2 for a gang, plus 1 when the dealer promotes that peng. At 3 points, if the dealer wins, you pay what every non-dealer would have owed, split with any other seat at 3. Needs Scoring Tiers on.",
  },
};


export const WENZHOU_RULE_ROWS_LEFT: { key: keyof Omit<WenzhouRules, "simplified">; label: string }[] = [
  { key: "niuPairRestriction", label: "Pair restriction (牛)" },
  { key: "deadWall", label: "Dead wall (留牌)" },
  { key: "noDiscardingWildcards", label: "No discarding wildcards" },
];

export const WENZHOU_RULE_ROWS_RIGHT: { key: keyof Omit<WenzhouRules, "simplified">; label: string }[] = [
  { key: "noWildcardClaims", label: "No wildcard claims" },
  { key: "discardPriority", label: "Discard priority (honors first)" },
  { key: "threeWildcardAutowin", label: "3-wildcard autowin" },
  { key: "scoringTiers", label: "Scoring tiers (记盘)" },
  { key: "caishenQian", label: "Caishen Qian (财神钱)" },
  { key: "maidiDingdi", label: "Maidi / Dingdi (买底/顶底)" },
  { key: "sanBei", label: "San Bei (三背)" },
];

export const WENZHOU_RULE_ROWS = [...WENZHOU_RULE_ROWS_LEFT, ...WENZHOU_RULE_ROWS_RIGHT];

export const WENZHOU_RULE_GROUPS: {
  groupKey: string;
  title: string;
  rules: { key: keyof Omit<WenzhouRules, "simplified">; label: string; description: string }[];
}[] = [
  {
    groupKey: "wildcards",
    title: "WILDCARD RULES",
    rules: [
      {
        key: "noDiscardingWildcards",
        label: "No discarding wildcards",
        description: "A wildcard can't be discarded — unless it's the only tile left in your hand to discard.",
      },
      {
        key: "noWildcardClaims",
        label: "No wildcard claims",
        description:
          "A held wildcard can only complete your own concealed hand — never a peng/chi/gang claimed off someone else's discard, or an upgrade from peng to gang.",
      },
      {
        key: "threeWildcardAutowin",
        label: "3-wildcard autowin",
        description: "Holding 3 physical wildcards in hand at once is an immediate win.",
      },
    ],
  },
  {
    groupKey: "handAndWall",
    title: "HAND & WALL",
    rules: [
      {
        key: "niuPairRestriction",
        label: "Pair restriction (牛)",
        description:
          "You can't claim a discard to win if a wildcard completes the pair — that only wins on a self-draw.",
      },
      {
        key: "deadWall",
        label: "Dead wall (留牌)",
        description: "The wall's last 16 tiles (8 stacks) are set aside. Once the rest run out, the hand is a draw.",
      },
      {
        key: "discardPriority",
        label: "Discard priority",
        description: "While you hold any wind or dragon tile, you must discard one of those before a numbered tile.",
      },
    ],
  },
  {
    groupKey: "scoring",
    title: "SCORING",
    rules: [
      {
        key: "scoringTiers",
        label: "Scoring tiers (记盘)",
        description:
          "Wins score Soft (1×), Hard (2×), or Double-Limit (4×) on a base stake that rises 2→4→6→8 the longer the dealer keeps the deal, capped at 8.",
      },
      {
        key: "caishenQian",
        label: "Caishen Qian (财神钱)",
        description:
          "Whoever holds a wildcard at the end of the hand collects (wildcards held × base stake) from every other seat, doubled on a Double-Limit win.",
      },
    ],
  },
  {
    groupKey: "betting",
    title: "BETTING & PENALTIES",
    rules: [
      {
        key: "maidiDingdi",
        label: "Maidi / Dingdi (买底/顶底)",
        description:
          "Before each hand, the dealer may raise the base stake by one step. Any non-dealer may counter, collecting that same step from the dealer if the dealer doesn't win.",
      },
      {
        key: "sanBei",
        label: "San Bei (三背)",
        description:
          "The dealer claiming your discard gives you 1 point for a chi or peng and 2 for a gang, plus 1 when the dealer promotes that peng. At 3 points, if the dealer wins, you pay what every non-dealer would have owed, split with any other seat at 3.",
      },
    ],
  },
];
