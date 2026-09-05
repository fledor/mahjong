import {
  dragonOf,
  isDragon,
  isFlower,
  isSuited,
  isWind,
  rankOf,
  suitOf,
  windOf,
  type TileId,
} from "@mahjong/rules-engine";
import type { TileFace } from "./Tile";

const WIND_CHAR: Record<string, string> = { dong: "東", nan: "南", xi: "西", bei: "北" };
const DRAGON_CHAR: Record<string, string> = { zhong: "中", fa: "發", bai: "白" };
const FLOWER_CHAR = ["春", "夏", "秋", "冬", "梅", "蘭", "菊", "竹"];

/* Translate engine identities to the tile renderer's face codes. */
export function tileFace(tile: TileId): TileFace {
  if (isFlower(tile)) return { suit: "h", ch: FLOWER_CHAR[tile - 34] };
  if (isWind(tile)) return { suit: "h", ch: WIND_CHAR[windOf(tile)] };
  if (isDragon(tile)) return { suit: "h", ch: DRAGON_CHAR[dragonOf(tile)] };
  if (isSuited(tile)) {
    const suit = suitOf(tile);
    return { suit: suit === "wan" ? "c" : suit === "tiao" ? "b" : "p", num: rankOf(tile) };
  }
  throw new Error(`tile ${tile} has no face mapping`);
}
