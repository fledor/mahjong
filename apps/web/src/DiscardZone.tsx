import { type TileId } from "@mahjong/rules-engine";
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { DEFAULT_DISCARD_GEOMETRY, DISCARD_LOCAL_H, DISCARD_LOCAL_W, DISCARD_TILE_H, DISCARD_TILE_W, discardLocalSize, discardTilePosition, ROTATION, type DiscardGeometry, type Side } from "./boardMath";
import { FLASH_DURATION_MS } from "./boardLayout";
import { Rotated } from "./BoardPieces";

/* Use the shortest signed rotation so the right-side flash turns -90 degrees instead of 270. */
const FLASH_ROTATION: Record<Side, number> = { bottom: 0, top: 180, left: 90, right: -90 };

/* Landscape presents opponents in turn order as upright rows beside the felt. */
export function DiscardZone({
  zone,
  tiles,
  lastInPlay,
  hideLastTile,
  hoveredTile,
  setHoveredTile,
}: {
  zone: Side;
  tiles: TileId[];
  lastInPlay: boolean;
  /* Hide the destination tile while its discard flash is playing. */
  hideLastTile: TileId | null;
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
}) {
  // Keep local discard coordinates unchanged; Rotated handles the outer dimensions.
  return (
    <div className={`discard-cell discard-cell--${zone}`}>
      <Rotated width={DISCARD_LOCAL_W} height={DISCARD_LOCAL_H} rotation={ROTATION[zone]}>
        <div className="discard-grid" style={{ width: DISCARD_LOCAL_W, height: DISCARD_LOCAL_H }}>
          {tiles.map((tile, i) => {
            if (i === tiles.length - 1 && tile === hideLastTile) return null;
            const { x, y } = discardTilePosition(i);
            // Hover highlighting takes precedence over the last-discard highlight.
            const isLastDiscard = lastInPlay && i === tiles.length - 1;
            const highlight = hoveredTile === null ? isLastDiscard : hoveredTile === tile;
            return (
              <Tile
                face={tileFace(tile)}
                w={DISCARD_TILE_W}
                h={DISCARD_TILE_H}
                key={i}
                style={{ position: "absolute", left: x, top: y }}
                highlight={highlight}
                dimmed={hoveredTile !== null && !highlight}
                onMouseEnter={() => setHoveredTile(tile)}
                onMouseLeave={() => setHoveredTile(null)}
              />
            );
          })}
        </div>
      </Rotated>
    </div>
  );
}

export function DiscardFlash({
  zone,
  tile,
  index,
  geometry = DEFAULT_DISCARD_GEOMETRY,
  startX,
  startY,
  flashW,
  flashH,
  anchorClassName,
  anchorStyle,
}: {
  zone: Side;
  tile: TileId;
  /* The discard's slot, used to place an invisible probe at its resting position. */
  index: number;
  /* Grid geometry; defaults to the desktop and portrait grid. */
  geometry?: DiscardGeometry;
  /* Drop point in screen pixels; omitted for a tap, which pops in place. */
  startX?: number;
  startY?: number;
  flashW: number;
  flashH: number;
  /* Felt-grid anchor; mobile landscape passes its own compact felt. */
  anchorClassName?: string;
  anchorStyle?: CSSProperties;
}) {
  // The felt's tilt and the side zones' rotation make computed offsets inexact, so measure an
  // invisible probe laid out like the real tile.
  const anchorRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [targetRect, setTargetRect] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const update = () => {
      const el = probeRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setTargetRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    if (anchorRef.current) resizeObserver.observe(anchorRef.current);
    if (probeRef.current) resizeObserver.observe(probeRef.current);
    window.addEventListener("resize", update);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const localSize = discardLocalSize(geometry);
  const { x, y } = discardTilePosition(index, geometry);

  return (
    <div
      className={anchorClassName ?? `discard-cell discard-cell--${zone} discard-flash`}
      style={anchorStyle}
      ref={anchorRef}
    >
      <Rotated width={localSize.w} height={localSize.h} rotation={ROTATION[zone]}>
        <div
          ref={probeRef}
          style={{ position: "absolute", left: x, top: y, width: geometry.tileW, height: geometry.tileH }}
        />
      </Rotated>
      {targetRect &&
        (() => {
          // Portal to body because .felt-inner clips flashes that start near its edge. The wrapper sits
          // on the target, so only the drag origin needs converting, using the tile's rendered scale.
          const uniformScale = (targetRect.width / geometry.tileW + targetRect.height / geometry.tileH) / 2;
          const targetCenterX = targetRect.left + targetRect.width / 2;
          const targetCenterY = targetRect.top + targetRect.height / 2;
          const startDx = startX !== undefined ? (startX - targetCenterX) / uniformScale : 0;
          const startDy = startY !== undefined ? (startY - targetCenterY) / uniformScale : 0;
          return createPortal(
            <div
              className="discard-flash-center"
              style={{
                position: "fixed",
                left: targetCenterX,
                top: targetCenterY,
                transform: `translate(-50%, -50%) scale(${uniformScale})`,
              }}
            >
              <div
                className="discard-flash-tile"
                style={
                  {
                    "--flash-start-dx": `${startDx}px`,
                    "--flash-start-dy": `${startDy}px`,
                    "--flash-rot": `${FLASH_ROTATION[zone]}deg`,
                    // Match the destination tile's true rendered width for every flash size.
                    "--flash-landing-scale": String(geometry.tileW / flashW),
                    animationDuration: `${FLASH_DURATION_MS}ms`,
                  } as CSSProperties
                }
              >
                <Tile face={tileFace(tile)} w={flashW} h={flashH} />
              </div>
            </div>,
            document.body,
          );
        })()}
    </div>
  );
}
