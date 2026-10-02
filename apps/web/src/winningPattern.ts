import type { TileId } from "@mahjong/rules-engine";

/* Indices of `tiles` that account for `evidence`, matching each evidence tile to one physical copy
 * so a pair and a chi sharing an identity highlight separately. */
export function evidenceIndices(tiles: readonly TileId[], evidence: readonly TileId[]): Set<number> {
  const remaining = [...evidence];
  const indices = new Set<number>();
  tiles.forEach((tile, index) => {
    const match = remaining.indexOf(tile);
    if (match < 0) return;
    remaining.splice(match, 1);
    indices.add(index);
  });
  return indices;
}
