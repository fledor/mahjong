import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { TileId } from "@mahjong/rules-engine";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
const AMBIENT_TILE_W = 30;

const AMBIENT_TILE_H = 42;

// Cover the tile's shadow as well as its face during pixel assembly.
const AMBIENT_COVER_MARGIN = 3;

const AMBIENT_COVER_MARGIN_BOTTOM = 16;

const AMBIENT_COVER_W = AMBIENT_TILE_W + AMBIENT_COVER_MARGIN * 2;

const AMBIENT_COVER_H = AMBIENT_TILE_H + AMBIENT_COVER_MARGIN + AMBIENT_COVER_MARGIN_BOTTOM;

// Match the approximate scanline spacing with small cover cells.
const AMBIENT_GRID_COLS = Math.round(AMBIENT_COVER_W / 3);

const AMBIENT_GRID_ROWS = Math.round(AMBIENT_COVER_H / 3);

const AMBIENT_CELL_W = AMBIENT_COVER_W / AMBIENT_GRID_COLS;

const AMBIENT_CELL_H = AMBIENT_COVER_H / AMBIENT_GRID_ROWS;

const AMBIENT_CELLS = Array.from({ length: AMBIENT_GRID_COLS * AMBIENT_GRID_ROWS }, (_, i) => ({
  x: (i % AMBIENT_GRID_COLS) * AMBIENT_CELL_W,
  y: Math.floor(i / AMBIENT_GRID_COLS) * AMBIENT_CELL_H,
}));

const AMBIENT_CELL_TRANSITION_MS = 500;

// Randomize every phase so independent tiles do not settle into synchronized cycles.
const AMBIENT_ASSEMBLE_RANGE: [number, number] = [1200, 2600];

const AMBIENT_HOLD_RANGE: [number, number] = [3500, 9000];

const AMBIENT_DISASSEMBLE_RANGE: [number, number] = [1200, 2600];

const AMBIENT_GAP_RANGE: [number, number] = [800, 6000];

function randomAmbientTile(): TileId {
  return Math.floor(Math.random() * 42);
}

function randomCellDelays(maxMs: number): number[] {
  return AMBIENT_CELLS.map(() => Math.random() * maxMs);
}

function randomPhaseMs([min, max]: [number, number]): number {
  return min + Math.random() * (max - min);
}

/* Confine each tile to its own slot to prevent overlap between animations. */
interface AmbientSlot {
  leftMin: number;
  leftMax: number;
  topMin: number;
  topMax: number;
}

// Tile slots cover the background; overlap checks keep them clear of the menu.
const AMBIENT_SLOT_COLS = 3;

const AMBIENT_SLOT_ROWS = 3;

const AMBIENT_SLOT_MARGIN = 3;

const AMBIENT_SLOTS: AmbientSlot[] = Array.from({ length: AMBIENT_SLOT_COLS * AMBIENT_SLOT_ROWS }, (_, i) => {
  const col = i % AMBIENT_SLOT_COLS;
  const row = Math.floor(i / AMBIENT_SLOT_COLS);
  const colW = 100 / AMBIENT_SLOT_COLS;
  const rowH = 100 / AMBIENT_SLOT_ROWS;
  return {
    leftMin: col * colW + AMBIENT_SLOT_MARGIN,
    leftMax: (col + 1) * colW - AMBIENT_SLOT_MARGIN,
    topMin: row * rowH + AMBIENT_SLOT_MARGIN,
    topMax: (row + 1) * rowH - AMBIENT_SLOT_MARGIN,
  };
});

function randomPosInSlot(slot: AmbientSlot): { left: number; top: number } {
  return {
    left: slot.leftMin + Math.random() * (slot.leftMax - slot.leftMin),
    top: slot.topMin + Math.random() * (slot.topMax - slot.topMin),
  };
}

// Forced disassembly must finish within the menu's despawn transition.
const AMBIENT_FORCED_DESPAWN_MS = 150;

/* Reveal and cover individual cells to assemble a tile without fading the whole face. */
function AmbientTile({
  slot,
  forceDespawn,
  checkOverlap,
}: {
  slot: AmbientSlot;
  forceDespawn: boolean;
  /* Read overlap checks through a ref so menu geometry changes do not restart the animation. */
  checkOverlap: (pos: { left: number; top: number }) => boolean;
}) {
  const [phase, setPhase] = useState<"in" | "hold" | "out" | "gap">("gap");
  const [tile, setTile] = useState<TileId>(randomAmbientTile);
  const [pos, setPos] = useState(() => randomPosInSlot(slot));
  const [delays, setDelays] = useState(() => randomCellDelays(AMBIENT_ASSEMBLE_RANGE[1]));
  // Share live phase and timers with the effect that interrupts the natural cycle.
  const phaseRef = useRef(phase);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Keep the latest overlap measurement without restarting the animation effect.
  const checkOverlapRef = useRef(checkOverlap);
  useLayoutEffect(() => {
    phaseRef.current = phase;
    checkOverlapRef.current = checkOverlap;
  });

  useEffect(() => {
    let cancelled = false;
    const after = (ms: number, fn: () => void) => {
      timersRef.current.push(
        setTimeout(() => {
          if (!cancelled) fn();
        }, ms),
      );
    };

    // A fully covered slot skips this cycle instead of spawning over the menu.
    function pickPos(): { left: number; top: number } | null {
      for (let i = 0; i < 15; i++) {
        const candidate = randomPosInSlot(slot);
        if (!checkOverlapRef.current(candidate)) return candidate;
      }
      return null;
    }

    function startCycle() {
      const nextPos = pickPos();
      if (!nextPos) {
        after(500, startCycle);
        return;
      }
      setTile(randomAmbientTile());
      setPos(nextPos);
      const assembleMs = randomPhaseMs(AMBIENT_ASSEMBLE_RANGE);
      setDelays(randomCellDelays(assembleMs));
      setPhase("in");

      const holdAt = assembleMs + AMBIENT_CELL_TRANSITION_MS;
      after(holdAt, () => setPhase("hold"));

      const outAt = holdAt + randomPhaseMs(AMBIENT_HOLD_RANGE);
      const disassembleMs = randomPhaseMs(AMBIENT_DISASSEMBLE_RANGE);
      after(outAt, () => {
        setDelays(randomCellDelays(disassembleMs));
        setPhase("out");
      });

      const gapAt = outAt + disassembleMs + AMBIENT_CELL_TRANSITION_MS;
      after(gapAt, () => setPhase("gap"));

      after(gapAt + randomPhaseMs(AMBIENT_GAP_RANGE), startCycle);
    }
    after(randomPhaseMs(AMBIENT_GAP_RANGE), startCycle);

    return () => {
      cancelled = true;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, [slot]);

  // Interrupt visible tiles with a short disassembly when starting the game.
  useEffect(() => {
    if (!forceDespawn) return;
    if (phaseRef.current !== "in" && phaseRef.current !== "hold") return;
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    setDelays(randomCellDelays(AMBIENT_FORCED_DESPAWN_MS));
    setPhase("out");
    timersRef.current.push(
      setTimeout(() => setPhase("gap"), AMBIENT_FORCED_DESPAWN_MS + AMBIENT_CELL_TRANSITION_MS),
    );
  }, [forceDespawn]);

  const revealed = phase === "in" || phase === "hold";

  return (
    <div className="ambient-tile" style={{ left: `${pos.left}%`, top: `${pos.top}%` }}>
      {/* Apply desaturation to the wrapper; a filter on the tile changes the containing block for
       * its fixed-background cover cells. */}
      <div className="ambient-tile-face">
        <Tile face={tileFace(tile)} w={AMBIENT_TILE_W} h={AMBIENT_TILE_H} />
      </div>
      <div
        className="ambient-tile-grid"
        style={{
          left: -AMBIENT_COVER_MARGIN,
          top: -AMBIENT_COVER_MARGIN,
          width: AMBIENT_COVER_W,
          height: AMBIENT_COVER_H,
        }}
      >
        {AMBIENT_CELLS.map((cell, i) => (
          <div
            key={i}
            className="ambient-tile-cell"
            style={{
              left: cell.x,
              top: cell.y,
              width: AMBIENT_CELL_W,
              height: AMBIENT_CELL_H,
              opacity: revealed ? 0 : 1,
              transitionDelay: `${delays[i]}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/* Measure the menu's footprint so background tiles cannot spawn beneath its translucent cards. */
export function AmbientTileLayer({
  forceDespawn = false,
  avoidRef,
}: {
  forceDespawn?: boolean;
  avoidRef?: RefObject<HTMLElement | null>;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  // Measure on each attempt because the visible menu card can change without a viewport resize.
  const checkOverlap = (pos: { left: number; top: number }): boolean => {
    const layerEl = layerRef.current;
    const avoidEl = avoidRef?.current;
    if (!layerEl || !avoidEl) return false;
    const layerRect = layerEl.getBoundingClientRect();
    const avoidRect = avoidEl.getBoundingClientRect();
    if (layerRect.width === 0 || layerRect.height === 0) return false;
    const tileLeft = layerRect.left + (pos.left / 100) * layerRect.width - AMBIENT_COVER_MARGIN;
    const tileTop = layerRect.top + (pos.top / 100) * layerRect.height - AMBIENT_COVER_MARGIN;
    const tileRight = tileLeft + AMBIENT_COVER_W;
    const tileBottom = tileTop + AMBIENT_COVER_H;
    return tileLeft < avoidRect.right && tileRight > avoidRect.left && tileTop < avoidRect.bottom && tileBottom > avoidRect.top;
  };

  return (
    <div className="ambient-layer" ref={layerRef}>
      {AMBIENT_SLOTS.map((slot, i) => (
        <AmbientTile key={i} slot={slot} forceDespawn={forceDespawn} checkOverlap={checkOverlap} />
      ))}
    </div>
  );
}
