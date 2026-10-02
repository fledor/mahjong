import type { PlayerState, TileId } from "@mahjong/rules-engine";

export function tilesFromCounts(counts: ArrayLike<number>): TileId[] {
  const tiles: TileId[] = [];
  for (let t = 0; t < counts.length; t++) {
    for (let i = 0; i < counts[t]!; i++) tiles.push(t);
  }
  return tiles;
}

/* Sorted hand with the just-drawn tile last, so the draw is easy to find. */
export function orderHand(
  counts: ArrayLike<number>,
  drawnTile: TileId | null,
): { tiles: TileId[]; drawnIndex: number } {
  const tiles = tilesFromCounts(counts);
  const idx = drawnTile === null ? -1 : tiles.indexOf(drawnTile);
  if (idx === -1) return { tiles, drawnIndex: -1 };
  tiles.splice(idx, 1);
  tiles.push(drawnTile!);
  return { tiles, drawnIndex: tiles.length - 1 };
}

export function concealedCount(player: PlayerState): number {
  return player.concealed.reduce((sum, n) => sum + n, 0);
}
