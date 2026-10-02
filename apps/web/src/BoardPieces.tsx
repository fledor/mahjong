import { seatWindOf, type MeldedSet, type Seat, type TileId } from "@mahjong/rules-engine";
import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Tile } from "./Tile";
import type { DraggedTile } from "./useTileDrag";
import { TileLabelContext } from "./TileLabelContext";
import { tileFace } from "./tileArt";
import { DISCARD_TILE_H, DISCARD_TILE_W, type Side } from "./boardMath";
import { WIND_GLYPH, WIND_PINYIN, WIND_ENGLISH } from "./seats";

/* The Latin label icon uses a pixel grid so its shape is independent of font rendering. */
export function TileLabelToggleButton({
  className,
  showTileLabels,
  onToggle,
}: {
  className: string;
  showTileLabels: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={onToggle}
      aria-pressed={showTileLabels}
      aria-label={showTileLabels ? "Hide tile labels" : "Show tile labels"}
    >
      {showTileLabels ? "A" : <span className="zhong-glyph">中</span>}
    </button>
  );
}

export function WindBadge({ seat, dealer }: { seat: Seat; dealer: Seat }) {
  const wind = seatWindOf(seat, dealer);
  const showTileLabels = useContext(TileLabelContext);
  return (
    <span className={`wind-badge${seat === dealer ? " wind-badge--dealer" : ""}`}>
      {WIND_GLYPH[wind]} {showTileLabels ? WIND_ENGLISH[wind] : WIND_PINYIN[wind]}
    </span>
  );
}

/* Show a deadline only to the player making the decision. */
export function TurnTimer({ deadlineAt }: { deadlineAt: number }) {
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, deadlineAt - Date.now()));
  useEffect(() => {
    const tick = () => setRemainingMs(Math.max(0, deadlineAt - Date.now()));
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [deadlineAt]);
  const seconds = Math.ceil(remainingMs / 1000);
  return (
    <div className={`turn-timer${seconds <= 5 ? " turn-timer--low" : ""}`}>{seconds}</div>
  );
}

/* Swap the outer dimensions for quarter turns so rotated content occupies the correct layout
 * space. */
export function Rotated({
  width,
  height,
  rotation,
  className,
  style,
  children,
}: {
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const swapped = rotation === 90 || rotation === 270;
  return (
    <div
      className={className}
      style={{ position: "relative", width: swapped ? height : width, height: swapped ? width : height }}
    >
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width,
          height,
          transform: rotation === 0 ? "translate(-50%, -50%)" : `translate(-50%, -50%) rotate(${rotation}deg)`,
          ...style,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* Concealed racks use shadows directed away from the felt. */
export function BackTile({ side, size }: { side: Side; size?: { w: number; h: number } }) {
  const vertical = side === "left" || side === "right";
  const w = size ? size.w : vertical ? DISCARD_TILE_H : DISCARD_TILE_W;
  const h = size ? size.h : vertical ? DISCARD_TILE_W : DISCARD_TILE_H;
  const shadow =
    side === "top"
      ? "0 -3px 0 #1a3a2a, 0 -6px 0 #0c1c14, 0 -9px 10px rgba(0,0,0,.5)"
      : side === "left"
        ? "-3px 0 0 #1a3a2a, -6px 0 0 #0c1c14, -9px 0 10px rgba(0,0,0,.5)"
        : side === "right"
          ? "3px 0 0 #1a3a2a, 6px 0 0 #0c1c14, 9px 0 10px rgba(0,0,0,.5)"
          : "0 3px 0 #1a3a2a, 0 6px 0 #0c1c14, 0 9px 10px rgba(0,0,0,.5)";
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: 2,
        backgroundColor: "#2f6047",
        backgroundImage:
          "radial-gradient(rgba(0,0,0,.18) 1px, transparent 1px), linear-gradient(#5aa079, #357051)",
        backgroundSize: "4px 4px, auto",
        boxShadow: shadow,
        border: "1px solid rgba(190,235,205,.18)",
      }}
    />
  );
}

/* Flowers follow melds as exposed tiles but remain separate groups. */
/* A concealed gang lies with its two outer tiles face down; null marks a face-down tile. */
function meldFaces(meld: MeldedSet): (TileId | null)[] {
  if (meld.exposed) return meld.tiles;
  if (meld.hidden) return meld.tiles.map(() => null);
  return [null, meld.tiles[0]!, meld.tiles[1]!, null];
}

export function MeldGroup({
  melds,
  flowers = [],
  rotation,
  tileSize = { w: DISCARD_TILE_W, h: DISCARD_TILE_H },
  hoveredTile,
  setHoveredTile,
  emphasis = null,
}: {
  melds: MeldedSet[];
  flowers?: TileId[];
  rotation: 0 | 90 | 180 | 270;
  tileSize?: { w: number; h: number };
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
  /* Tutorial highlight that overrides hover emphasis. */
  emphasis?: ReadonlySet<TileId> | null;
}) {
  const rotClass =
    rotation === 180 ? " meld-row--rot180" : rotation === 90 ? " meld-row--rot90" : rotation === 270 ? " meld-row--rot270" : "";
  return (
    <div className={`meld-row${rotClass}`}>
      {melds.map((meld, i) => (
        <span className="meld" key={i}>
          {meldFaces(meld).map((tile, j) => tile === null ? <BackTile side="bottom" size={tileSize} key={j} /> : (
            <Tile
              face={tileFace(tile)}
              w={tileSize.w}
              h={tileSize.h}
              key={j}
              highlight={emphasis ? emphasis.has(tile) : hoveredTile === tile}
              dimmed={emphasis ? !emphasis.has(tile) : hoveredTile !== null && hoveredTile !== tile}
              onMouseEnter={() => setHoveredTile(tile)}
              onMouseLeave={() => setHoveredTile(null)}
            />
          ))}
        </span>
      ))}
      {flowers.map((tile, i) => (
        <span className="meld" key={`flower${i}`}>
          <Tile
            face={tileFace(tile)}
            w={tileSize.w}
            h={tileSize.h}
            highlight={emphasis ? emphasis.has(tile) : hoveredTile === tile}
            dimmed={emphasis ? !emphasis.has(tile) : hoveredTile !== null && hoveredTile !== tile}
            onMouseEnter={() => setHoveredTile(tile)}
            onMouseLeave={() => setHoveredTile(null)}
          />
        </span>
      ))}
    </div>
  );
}

/* The tile following the pointer during a drag, portaled above every layout. */
export function DragClone({ drag, attach }: { drag: DraggedTile | null; attach: (el: HTMLDivElement | null) => void }) {
  if (!drag) return null;
  return createPortal(
    <div ref={attach} style={{ position: "fixed", left: 0, top: 0, width: drag.w, height: drag.h, pointerEvents: "none", zIndex: 1000 }}>
      <Tile face={tileFace(drag.tile)} w={drag.w} h={drag.h} highlight />
    </div>,
    document.body,
  );
}
