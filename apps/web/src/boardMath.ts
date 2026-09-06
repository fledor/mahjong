
export type Side = "top" | "left" | "right" | "bottom";

/* Rotate placed tiles toward their owner's side of the table. */
export const ROTATION: Record<Side, 0 | 90 | 180 | 270> = { bottom: 0, top: 180, left: 90, right: 270 };

/* Keep the discard-grid dimensions in App.css aligned with these shared tile sizes. */
export const DISCARD_TILE_W = 30;
export const DISCARD_TILE_H = 41;

/* Widen later rows into unused corner cells without moving the first row away from the prompt. */
export const DISCARD_ROW_CAPACITY = [6, 8, 10];

export interface DiscardGeometry {
  tileW: number;
  tileH: number;
  gap: number;
}

export const DEFAULT_DISCARD_GEOMETRY: DiscardGeometry = { tileW: DISCARD_TILE_W, tileH: DISCARD_TILE_H, gap: 3 };

export function discardLocalSize(geometry: DiscardGeometry = DEFAULT_DISCARD_GEOMETRY): { w: number; h: number } {
  const maxCap = Math.max(...DISCARD_ROW_CAPACITY);
  return {
    w: maxCap * geometry.tileW + (maxCap - 1) * geometry.gap,
    h: geometry.tileH * DISCARD_ROW_CAPACITY.length + geometry.gap * (DISCARD_ROW_CAPACITY.length - 1),
  };
}

/* The unrotated content box shared by discard placement and flash offsets. */
export const DISCARD_LOCAL_W = discardLocalSize().w;
export const DISCARD_LOCAL_H = discardLocalSize().h;

/* Rows fill left to right; overflow extends the last row rather than adding depth to the zone. */
export function discardTilePosition(
  index: number,
  geometry: DiscardGeometry = DEFAULT_DISCARD_GEOMETRY,
): { x: number; y: number } {
  let row = 0;
  let col = index;
  while (row < DISCARD_ROW_CAPACITY.length - 1 && col >= DISCARD_ROW_CAPACITY[row]!) {
    col -= DISCARD_ROW_CAPACITY[row]!;
    row++;
  }
  return { x: col * (geometry.tileW + geometry.gap), y: row * (geometry.tileH + geometry.gap) };
}

export function flashOffset(
  zone: Side,
  index: number,
  geometry: DiscardGeometry = DEFAULT_DISCARD_GEOMETRY,
): { dx: number; dy: number } {
  const { x, y } = discardTilePosition(index, geometry);
  const { w: localW, h: localH } = discardLocalSize(geometry);
  const dxLocal = x + geometry.tileW / 2 - localW / 2;
  const dyLocal = y + geometry.tileH / 2 - localH / 2;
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
