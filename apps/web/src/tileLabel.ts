import type { TileSuit } from "./Tile";

/* Honors share letters (west and white are both "W"); the art disambiguates, as at a table. */
const WIND_LABEL: Record<string, string> = { 東: "E", 南: "S", 西: "W", 北: "N" };
const DRAGON_LABEL: Record<string, string> = { 中: "R", 發: "G", 白: "W" };

export function cornerLabel(suit: TileSuit, num: number, ch: string): string | null {
  if (suit !== "h") return String(num);
  return WIND_LABEL[ch] ?? DRAGON_LABEL[ch] ?? null;
}
