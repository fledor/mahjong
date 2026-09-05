
export type Side = "top" | "left" | "right" | "bottom";

/* Rotate placed tiles toward their owner's side of the table. */
export const ROTATION: Record<Side, 0 | 90 | 180 | 270> = { bottom: 0, top: 180, left: 90, right: 270 };

/* Keep the discard-grid dimensions in App.css aligned with these shared tile sizes. */
export const DISCARD_TILE_W = 30;
export const DISCARD_TILE_H = 41;

/* Widen later rows into unused corner cells without moving the first row away from the prompt. */
export const DISCARD_ROW_CAPACITY = [6, 8, 10];

/* The unrotated content box shared by discard placement and flash offsets. */
export const DISCARD_LOCAL_W =
  Math.max(...DISCARD_ROW_CAPACITY) * DISCARD_TILE_W + (Math.max(...DISCARD_ROW_CAPACITY) - 1) * 3;
export const DISCARD_LOCAL_H = DISCARD_TILE_H * DISCARD_ROW_CAPACITY.length + 3 * (DISCARD_ROW_CAPACITY.length - 1);

/* Rows fill left to right; overflow extends the last row rather than adding depth to the zone. */
export function discardTilePosition(index: number): { x: number; y: number } {
  let row = 0;
  let col = index;
  while (row < DISCARD_ROW_CAPACITY.length - 1 && col >= DISCARD_ROW_CAPACITY[row]!) {
    col -= DISCARD_ROW_CAPACITY[row]!;
    row++;
  }
  return { x: col * (DISCARD_TILE_W + 3), y: row * (DISCARD_TILE_H + 3) };
}

export function flashOffset(zone: Side, index: number): { dx: number; dy: number } {
  const { x, y } = discardTilePosition(index);
  const dxLocal = x + DISCARD_TILE_W / 2 - DISCARD_LOCAL_W / 2;
  const dyLocal = y + DISCARD_TILE_H / 2 - DISCARD_LOCAL_H / 2;
  switch (ROTATION[zone]) {
    case 0:
      return { dx: dxLocal, dy: dyLocal };
    case 180:
      return { dx: -dxLocal, dy: -dyLocal };
    case 90:
      return { dx: -dyLocal, dy: dxLocal };
    case 270:
      return { dx: dyLocal, dy: -dxLocal };
  }
}
