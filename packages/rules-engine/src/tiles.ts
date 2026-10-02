/* Canonical tile encoding: a flat index 0-33 covering the standard 136-tile set
 * (4 copies each). Suited tiles are laid out as three contiguous 9-tile blocks
 * so that "same suit, consecutive rank" is a simple index range check.
 *
 *   0-8   wan (万/萬) — characters, rank 1-9
 *   9-17  tiao (条/索) — bamboo, rank 1-9
 *   18-26 tong (筒) — circles, rank 1-9
 *   27-30 winds: dong, nan, xi, bei (东南西北)
 *   31-33 dragons: zhong, fa, bai (中发白)
 *   34-41 flowers/seasons (花牌), one copy each — tracked separately, never
 *          part of the concealed count array */
export type TileId = number;

export const TILE_TYPE_COUNT = 34;
export const COPIES_PER_TILE = 4;

export const Suit = {
  Wan: "wan",
  Tiao: "tiao",
  Tong: "tong",
  Wind: "wind",
  Dragon: "dragon",
} as const;
export type Suit = (typeof Suit)[keyof typeof Suit];

const SUITED_BLOCK_SIZE = 9;
const WIND_START = 27;
const DRAGON_START = 31;
export const FLOWER_START = 34;
export const FLOWER_COUNT = 8;

export const Wind = ["dong", "nan", "xi", "bei"] as const;
export type WindName = (typeof Wind)[number];

export const Dragon = ["zhong", "fa", "bai"] as const;
export type DragonName = (typeof Dragon)[number];

export function isSuited(tile: TileId): boolean {
  return tile < WIND_START;
}

export function isHonor(tile: TileId): boolean {
  return tile >= WIND_START && tile < FLOWER_START;
}

export function isWind(tile: TileId): boolean {
  return tile >= WIND_START && tile < DRAGON_START;
}

export function isDragon(tile: TileId): boolean {
  return tile >= DRAGON_START && tile < FLOWER_START;
}

export function isFlower(tile: TileId): boolean {
  return tile >= FLOWER_START;
}

const FLOWER_NAMES = [
  "spring",
  "summer",
  "autumn",
  "winter",
  "plum",
  "lily",
  "chrysanthemum",
  "bamboo",
] as const;

export function flowerName(tile: TileId): string {
  if (!isFlower(tile)) throw new Error(`tile ${tile} is not a flower`);
  return FLOWER_NAMES[tile - FLOWER_START]!;
}

export function suitOf(tile: TileId): Suit {
  if (tile < SUITED_BLOCK_SIZE) return Suit.Wan;
  if (tile < SUITED_BLOCK_SIZE * 2) return Suit.Tiao;
  if (tile < WIND_START) return Suit.Tong;
  if (tile < DRAGON_START) return Suit.Wind;
  return Suit.Dragon;
}

/* 1-9 for suited tiles; throws for honors (use windOf/dragonOf instead). */
export function rankOf(tile: TileId): number {
  if (!isSuited(tile)) {
    throw new Error(`tile ${tile} is an honor tile, has no numeric rank`);
  }
  return (tile % SUITED_BLOCK_SIZE) + 1;
}

export function windOf(tile: TileId): WindName {
  if (!isWind(tile)) throw new Error(`tile ${tile} is not a wind tile`);
  return Wind[tile - WIND_START]!;
}

export function dragonOf(tile: TileId): DragonName {
  if (!isDragon(tile)) throw new Error(`tile ${tile} is not a dragon tile`);
  return Dragon[tile - DRAGON_START]!;
}

export function isTerminal(tile: TileId): boolean {
  return isSuited(tile) && (rankOf(tile) === 1 || rankOf(tile) === 9);
}

/* Terminal or honor — the tiles relevant to "all terminals/honors"-style fan. */
export function isTerminalOrHonor(tile: TileId): boolean {
  return isTerminal(tile) || isHonor(tile);
}

/* A chi can start here without crossing a suit boundary. */
export function canStartChi(tile: TileId): boolean {
  return isSuited(tile) && rankOf(tile) <= 7;
}

const SUIT_SUFFIX: Record<string, number> = { w: 0, t: 9, o: 18 };
const HONOR_NAME_TO_TILE: Record<string, TileId> = {
  dong: 27,
  nan: 28,
  xi: 29,
  bei: 30,
  zhong: 31,
  fa: 32,
  bai: 33,
};

/* Test shorthand: "1w".."9w" (wan), "1t".."9t" (tiao), "1o".."9o" (tong), or honor names. */
export function parseTile(token: string): TileId {
  const lower = token.toLowerCase();
  if (lower in HONOR_NAME_TO_TILE) return HONOR_NAME_TO_TILE[lower]!;
  const match = /^([1-9])([wto])$/.exec(lower);
  if (!match) throw new Error(`unrecognised tile token: "${token}"`);
  const rank = Number(match[1]);
  const base = SUIT_SUFFIX[match[2]!]!;
  return base + rank - 1;
}

/* Parses a whitespace/comma-separated list of tile tokens into tile counts. */
export function parseHand(tokens: string): Uint8Array {
  const counts = new Uint8Array(TILE_TYPE_COUNT);
  for (const token of tokens.split(/[\s,]+/).filter(Boolean)) {
    counts[parseTile(token)]!++;
  }
  return counts;
}

export function tileToString(tile: TileId): string {
  if (isFlower(tile)) return flowerName(tile);
  if (isSuited(tile)) {
    const suffix = tile < 9 ? "w" : tile < 18 ? "t" : "o";
    return `${rankOf(tile)}${suffix}`;
  }
  if (isWind(tile)) return windOf(tile);
  return dragonOf(tile);
}

export function totalTileCount(counts: ArrayLike<number>): number {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i]!;
  return total;
}

/* Builds a full wall (34 types x 4 + optionally 8 flowers), unshuffled. */
export function buildFullWall(includeFlowers = true): TileId[] {
  const wall: TileId[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    for (let copy = 0; copy < COPIES_PER_TILE; copy++) wall.push(tile);
  }
  if (includeFlowers) {
    for (let f = 0; f < FLOWER_COUNT; f++) wall.push(FLOWER_START + f);
  }
  return wall;
}
