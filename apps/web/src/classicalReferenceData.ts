import { CLASSICAL_LIMIT_HAND_NAMES, parseTile, type TileId } from "@mahjong/rules-engine";
import type { PatternInfo } from "./referenceData";

function t(...tokens: string[]): TileId[] {
  return tokens.map(parseTile);
}

const SEASON_TILE_IDS: TileId[] = [34, 35, 36, 37];
const FLOWER_TILE_IDS: TileId[] = [38, 39, 40, 41];
const REST = t("1w", "2w", "3w", "4t", "5t", "6t", "7o", "8o", "9o", "5w", "5w");

export interface ClassicalRow {
  name: string;
  value: string;
}

export const CLASSICAL_SET_ROWS: ClassicalRow[] = [
  { name: "Peng 2 to 8", value: "2 / 4" },
  { name: "Peng 1/9/honor", value: "4 / 8" },
  { name: "Gang 2 to 8", value: "8 / 16" },
  { name: "Gang 1/9/honor", value: "16 / 32" },
  { name: "Dragon or wind pair", value: "2" },
  { name: "Flower or season", value: "4" },
];

export const CLASSICAL_GOING_OUT_ROWS: ClassicalRow[] = [
  { name: "Going Out", value: "20" },
  { name: "Tile from the wall", value: "2" },
  { name: "Only Possible Tile", value: "2" },
  { name: "Completing the Pair", value: "2 / 4" },
];

export const CLASSICAL_EVERY_HAND_DOUBLES: ClassicalRow[] = [
  { name: "Dragon Peng", value: "×2" },
  { name: "Seat Wind", value: "×2" },
  { name: "Prevalent Wind", value: "×2" },
  { name: "Three Concealed Pengs", value: "×2" },
  { name: "Small Three Dragons", value: "×2" },
  { name: "Small Four Winds", value: "×2" },
  { name: "Great Three Dragons", value: "×4" },
  { name: "Great Four Winds", value: "×4" },
  { name: "Own Flower and Season", value: "×2" },
  { name: "All Flowers", value: "×2" },
  { name: "All Seasons", value: "×2" },
];

export const CLASSICAL_WINNING_DOUBLES: ClassicalRow[] = [
  { name: "Zero-Point Hand", value: "×2" },
  { name: "All Pengs", value: "×2" },
  { name: "Fully Concealed Hand", value: "×2" },
  { name: "Mixed One Suit", value: "×2" },
  { name: "All One Suit", value: "×8" },
  { name: "Mixed Orphans", value: "×2" },
  { name: "Win by Gang", value: "×2" },
  { name: "Win by Last Catch", value: "×2" },
  { name: "Robbing the Gang", value: "×2" },
];

export const CLASSICAL_LIMIT_HANDS = CLASSICAL_LIMIT_HAND_NAMES;

const PENG_INFO: PatternInfo = {
  tiles: t("5o", "5o", "5o"),
  description: "Two points for an exposed peng of 2 to 8, four for one of 1, 9 or honors. A concealed peng, including one held in a losing hand, scores twice as much.",
};
const GANG_INFO: PatternInfo = {
  tiles: t("9t", "9t", "9t", "9t"),
  description: "Eight points for an exposed gang of 2 to 8, sixteen for one of 1, 9 or honors. A concealed gang scores twice as much.",
};
const DRAGON_PENG_INFO: PatternInfo = {
  tiles: t("zhong", "zhong", "zhong"),
  description: "×2 for each peng or gang of dragons, in every hand.",
};
const PAIR_INFO: PatternInfo = {
  tiles: t("fa", "fa"),
  description: "Two points for a pair of dragons, of the seat wind or of the prevalent wind; four for a wind that is both.",
};

export const CLASSICAL_PATTERN_INFO: Record<string, PatternInfo> = {
  "Peng 2 to 8": PENG_INFO,
  "Peng 1/9/honor": { ...PENG_INFO, tiles: t("1w", "1w", "1w") },
  "Gang 2 to 8": { ...GANG_INFO, tiles: t("4w", "4w", "4w", "4w") },
  "Gang 1/9/honor": GANG_INFO,
  "Exposed Peng": PENG_INFO,
  "Concealed Peng": PENG_INFO,
  "Exposed Gang": GANG_INFO,
  "Concealed Gang": GANG_INFO,
  "Dragon or wind pair": PAIR_INFO,
  "Dragon Pair": PAIR_INFO,
  "Seat Wind Pair": { ...PAIR_INFO, tiles: t("nan", "nan") },
  "Prevalent Wind Pair": { ...PAIR_INFO, tiles: t("dong", "dong") },
  "Flower or season": { tiles: [SEASON_TILE_IDS[0]!, FLOWER_TILE_IDS[0]!], description: "Four points for each flower or season, in every hand." },
  Flowers: { tiles: [SEASON_TILE_IDS[0]!, FLOWER_TILE_IDS[0]!], description: "Four points for each flower or season, in every hand." },
  "Going Out": { tiles: [], description: "Twenty points for completing the hand." },
  "Winning Tile from the Wall": { tiles: [], description: "Two points when the winner draws the winning tile." },
  "Tile from the wall": { tiles: [], description: "Two points when the winner draws the winning tile." },
  "Only Possible Tile": {
    tiles: t("3w"),
    fillerTiles: t("1w", "2w"),
    description: "Two points when exactly one tile type could complete the hand, judged by its shape alone.",
  },
  "Completing the Pair": { tiles: t("zhong", "zhong"), description: "Two points when the winning tile completes a pair of 2 to 8, four for a pair of 1, 9 or honors." },
  "Dragon Peng": DRAGON_PENG_INFO,
  "Red Dragon": DRAGON_PENG_INFO,
  "Green Dragon": { ...DRAGON_PENG_INFO, tiles: t("fa", "fa", "fa") },
  "White Dragon": { ...DRAGON_PENG_INFO, tiles: t("bai", "bai", "bai") },
  "Seat Wind": { tiles: t("nan", "nan", "nan"), description: "×2 for a peng or gang of the seat wind, in every hand." },
  "Prevalent Wind": { tiles: t("dong", "dong", "dong"), description: "×2 for a peng or gang of the prevalent wind, in every hand." },
  "Three Concealed Pengs": {
    tiles: t("2w", "2w", "2w", "6t", "6t", "6t", "8o", "8o", "8o"),
    description: "×2 for three concealed pengs or gangs, in every hand. A peng completed by a discard does not count.",
  },
  "Small Three Dragons": {
    tiles: t("zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai"),
    description: "Two dragon pengs and a dragon pair: ×2 on top of each peng's own ×2.",
  },
  "Small Four Winds": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "bei", "bei"),
    description: "Three wind pengs and a wind pair: ×2.",
  },
  "Great Three Dragons": {
    tiles: t("zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai", "bai"),
    description: "Three dragon pengs or gangs. A limit hand for the winner when the fourth set is a peng or gang; otherwise ×4, on top of each peng's own ×2.",
  },
  "Great Four Winds": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "bei", "bei", "bei"),
    description: "Four wind pengs or gangs. A limit hand for the winner; ×4 in a losing hand, on top of the wind pengs' own multipliers.",
  },
  "Own Flower and Season": {
    tiles: [SEASON_TILE_IDS[0]!, FLOWER_TILE_IDS[0]!],
    description: "×2 for holding both the flower and the season of the seat wind: 1 for East, 2 South, 3 West, 4 North.",
  },
  "All Flowers": { tiles: FLOWER_TILE_IDS, description: "×2 for all four flowers." },
  "All Seasons": { tiles: SEASON_TILE_IDS, description: "×2 for all four seasons." },
  "Zero-Point Hand": {
    tiles: t("1w", "2w", "3w", "4t", "5t", "6t", "7o", "8o", "9o", "2o", "3o", "4o", "5w", "5w"),
    description: "×2 for a winning hand whose sets, pair and flowers score nothing.",
  },
  "All Pengs": {
    tiles: t("2w", "2w", "2w", "7o", "7o", "7o", "4w", "4w", "4w", "dong", "dong", "dong"),
    fillerTiles: t("9t", "9t"),
    description: "×2 for a winning hand with no chi.",
  },
  "Fully Concealed Hand": { tiles: [], description: "×2 when the winner exposed no sets. A discard completing the last set still counts." },
  "Mixed One Suit": {
    tiles: t("1w", "2w", "3w", "5w", "5w", "5w", "7w", "8w", "9w", "zhong", "zhong", "zhong", "dong", "dong"),
    description: "×2 for a winning hand of one suit with honors.",
  },
  "All One Suit": {
    tiles: t("1w", "2w", "3w", "4w", "5w", "6w", "7w", "8w", "9w", "2w", "2w", "2w", "8w", "8w"),
    description: "×8 for a winning hand of one suit, with no honors.",
  },
  "Mixed Orphans": {
    tiles: t("1w", "1w", "1w", "9t", "9t", "9t", "1o", "1o", "1o", "dong", "dong", "dong", "zhong", "zhong"),
    description: "×2 for a winning hand of only 1s, 9s and honors.",
  },
  "Win by Gang": { tiles: [], description: "×2 for winning on a gang replacement from the dead wall." },
  "Win by Last Catch": { tiles: [], description: "×2 for winning on the live wall's last tile, or on a discard after it." },
  "Robbing the Gang": { tiles: [], description: "×2 for winning on the tile another player adds to an exposed peng." },
  "Heavenly Hand": { tiles: [], fillerTiles: REST, description: "East is complete with the dealt fourteen tiles." },
  "Earthly Hand": { tiles: [], fillerTiles: REST, description: "Another player wins on East's first discard." },
  "Concealed Pure One Suit": {
    tiles: t("1o", "2o", "3o", "4o", "5o", "6o", "7o", "8o", "9o", "3o", "4o", "5o", "8o", "8o"),
    description: "One suit only, with no exposed sets.",
  },
  "Hidden Treasure": {
    tiles: t("2w", "2w", "2w", "6t", "6t", "6t", "8o", "8o", "8o", "nan", "nan", "nan", "9w", "9w"),
    description: "Four concealed pengs or gangs, with the winning tile drawn from the wall.",
  },
  "All Honors": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "zhong", "zhong", "zhong", "fa", "fa"),
    description: "Only winds and dragons.",
  },
  "All Terminals": {
    tiles: t("1w", "1w", "1w", "9w", "9w", "9w", "1t", "1t", "1t", "9o", "9o", "9o", "1o", "1o"),
    description: "Only 1s and 9s.",
  },
  "Twisting Snake": {
    tiles: t("1t", "1t", "1t", "2t", "3t", "4t", "5t", "5t", "6t", "7t", "8t", "9t", "9t", "9t"),
    description: "One suit: pengs of 1 and 9, a pair of 2, 5 or 8, and two chi of the remaining ranks.",
  },
  "All Gangs": {
    tiles: t("2w", "2w", "2w", "2w", "6t", "6t", "6t", "6t", "8o", "8o", "8o", "8o", "nan", "nan", "nan", "nan"),
    fillerTiles: t("9w", "9w"),
    description: "Four gangs.",
  },
  "All Green": {
    tiles: t("2t", "3t", "4t", "2t", "3t", "4t", "6t", "6t", "6t", "8t", "8t", "fa", "fa", "fa"),
    description: "Only 2, 3, 4, 6 and 8 tiao and fa.",
  },
  "Nine Gates": {
    tiles: t("1w", "1w", "1w", "2w", "3w", "4w", "5w", "6w", "7w", "8w", "9w", "9w", "9w"),
    description: "Concealed 1112345678999 of one suit, completed by any tile of that suit.",
  },
  "Thirteen Orphans": {
    tiles: t("1w", "9w", "1t", "9t", "1o", "9o", "dong", "nan", "xi", "bei", "zhong", "fa", "bai", "bai"),
    description: "One of each 1, 9 and honor, plus a pair of one of them.",
  },
  "Gang on Gang": { tiles: [], description: "Winning on the replacement of a second gang declared in one turn." },
  "Plum Blossom on the Roof": { tiles: t("5o"), description: "Winning on a gang replacement that is 5 tong." },
  "Moon from the Bottom of the Sea": { tiles: t("1o"), description: "Self-drawing the live wall's last tile when it is 1 tong." },
  "Scratching a Carrying Pole": { tiles: t("2t"), description: "Winning by robbing a gang of 2 tiao." },
  "Nine Successive Wins": { tiles: [], description: "East's ninth win in a row. The deal then passes." },
};
