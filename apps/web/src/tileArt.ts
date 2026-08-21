import type { TileId } from "@mahjong/rules-engine";


const MAN = ["Man1", "Man2", "Man3", "Man4", "Man5", "Man6", "Man7", "Man8", "Man9"];
const SOU = ["Sou1", "Sou2", "Sou3", "Sou4", "Sou5", "Sou6", "Sou7", "Sou8", "Sou9"];
const PIN = ["Pin1", "Pin2", "Pin3", "Pin4", "Pin5", "Pin6", "Pin7", "Pin8", "Pin9"];
const WINDS = ["Ton", "Nan", "Shaa", "Pei"];
const DRAGONS = ["Chun", "Hatsu", "Haku"];

export function tileImage(tile: TileId): string {
  if (tile < 9) return `/tiles/${MAN[tile]}.svg`;
  if (tile < 18) return `/tiles/${SOU[tile - 9]}.svg`;
  if (tile < 27) return `/tiles/${PIN[tile - 18]}.svg`;
  if (tile < 31) return `/tiles/${WINDS[tile - 27]}.svg`;
  return `/tiles/${DRAGONS[tile - 31]}.svg`;
}

export const TILE_BACK = "/tiles/Back.svg";
