import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { TileId } from "@mahjong/rules-engine";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { gapScale, type SelectedTile } from "./tileCatch";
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

const AMBIENT_CAUGHT_DISASSEMBLE_MS = 120;

// Past this point most cells have covered the tile again, so it no longer looks clickable.
const AMBIENT_GRACE_FRACTION = 0.6;

/* Hooks for catching tiles; the layer behaves as plain decoration without them. */
export interface AmbientCatch {
  /* Returns the slots whose tiles were collected and should disappear. */
  onSelect: (pick: SelectedTile) => number[];
  onGone: (slot: number, cycle: number) => void;
  pickTile: (onScreen: readonly TileId[]) => TileId;
  selected: readonly { slot: number; cycle: number }[];
  boosted: boolean;
}

/* Reveal and cover individual cells to assemble a tile without fading the whole face. */
function AmbientTile({
  slot,
  index,
  forceDespawn,
  checkOverlap,
  catching,
  onPick,
  getOnScreen,
  onShow,
  onRegister,
}: {
  slot: AmbientSlot;
  index: number;
  forceDespawn: boolean;
  catching?: AmbientCatch;
  onPick: (cycle: number, tile: TileId) => void;
  /* Tiles shown by the other slots, so spawns respect how many copies exist. */
  getOnScreen: () => TileId[];
  onShow: (tile: TileId | null) => void;
  /* Lets the layer collect this tile when another tile's click completes a meld. */
  onRegister: (collect: (() => void) | null) => void;
  /* Read overlap checks through a ref so menu geometry changes do not restart the animation. */
  checkOverlap: (pos: { left: number; top: number }) => boolean;
}) {
  const [phase, setPhase] = useState<"in" | "hold" | "out" | "gap">("gap");
  const [cycle, setCycle] = useState(0);
  const [grace, setGrace] = useState(false);
  const [tile, setTile] = useState<TileId>(randomAmbientTile);
  const [pos, setPos] = useState(() => randomPosInSlot(slot));
  const [delays, setDelays] = useState(() => randomCellDelays(AMBIENT_ASSEMBLE_RANGE[1]));
  // Share live phase and timers with the effect that interrupts the natural cycle.
  const phaseRef = useRef(phase);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  // Keep the latest overlap measurement without restarting the animation effect.
  const checkOverlapRef = useRef(checkOverlap);
  const catchingRef = useRef(catching);
  const tileRef = useRef(tile);
  const cycleRef = useRef(cycle);
  const graceRef = useRef(grace);
  const onRegisterRef = useRef(onRegister);
  const getOnScreenRef = useRef(getOnScreen);
  const onShowRef = useRef(onShow);
  // Set by the animation effect so a click can restart the cycle it owns.
  const catchNowRef = useRef<() => void>(() => {});
  const rescheduleRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    phaseRef.current = phase;
    checkOverlapRef.current = checkOverlap;
    catchingRef.current = catching;
    tileRef.current = tile;
    cycleRef.current = cycle;
    graceRef.current = grace;
    onRegisterRef.current = onRegister;
    getOnScreenRef.current = getOnScreen;
    onShowRef.current = onShow;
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

    const nextGapMs = () => randomPhaseMs(AMBIENT_GAP_RANGE) * gapScale(catchingRef.current?.boosted ?? false);

    function startCycle() {
      const nextPos = pickPos();
      if (!nextPos) {
        after(500, startCycle);
        return;
      }
      const nextTile = catchingRef.current?.pickTile(getOnScreenRef.current()) ?? randomAmbientTile();
      onShowRef.current(nextTile);
      setTile(nextTile);
      setCycle(value => value + 1);
      setGrace(false);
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
        setGrace(true);
      });
      after(outAt + disassembleMs * AMBIENT_GRACE_FRACTION, () => setGrace(false));

      const gapAt = outAt + disassembleMs + AMBIENT_CELL_TRANSITION_MS;
      after(gapAt, () => setPhase("gap"));

      after(gapAt + nextGapMs(), startCycle);
    }
    after(nextGapMs(), startCycle);

    // Between tiles, the only pending timer is the next spawn, so it can be replaced.
    rescheduleRef.current = () => {
      if (phaseRef.current !== "gap") return;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      after(nextGapMs(), startCycle);
    };

    catchNowRef.current = () => {
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      const gapAt = AMBIENT_CAUGHT_DISASSEMBLE_MS + AMBIENT_CELL_TRANSITION_MS;
      setDelays(randomCellDelays(AMBIENT_CAUGHT_DISASSEMBLE_MS));
      setPhase("out");
      setGrace(false);
      after(gapAt, () => setPhase("gap"));
      after(gapAt + nextGapMs(), startCycle);
    };

    return () => {
      cancelled = true;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, [slot]);

  const boosted = catching?.boosted ?? false;
  useEffect(() => {
    if (boosted) rescheduleRef.current();
  }, [boosted]);

  useEffect(() => {
    onRegisterRef.current(() => catchNowRef.current());
    return () => onRegisterRef.current(null);
  }, []);

  useEffect(() => {
    if (phase !== "gap") return;
    onShowRef.current(null);
    if (cycleRef.current > 0) catchingRef.current?.onGone(index, cycleRef.current);
  }, [phase, index]);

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
  const catchable = catching !== undefined && (phase === "hold" || (phase === "out" && grace));
  const selected = catching?.selected.some(entry => entry.slot === index && entry.cycle === cycle) ?? false;

  return (
    <div
      className={`ambient-tile${catchable ? " ambient-tile--catchable" : ""}${selected ? " ambient-tile--selected" : ""}`}
      style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
      role="presentation"
      onClick={catchable ? () => onPick(cycle, tile) : undefined}
    >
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
  avoidRefs = [],
  catching,
}: {
  forceDespawn?: boolean;
  avoidRefs?: RefObject<HTMLElement | null>[];
  catching?: AmbientCatch;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const collectors = useRef(new Map<number, () => void>());
  const shown = useRef(new Map<number, TileId>());
  const pick = (slot: number, cycle: number, tile: TileId) => {
    if (!catching) return;
    for (const consumed of catching.onSelect({ slot, cycle, tile })) collectors.current.get(consumed)?.();
  };
  // Measure on each attempt because the visible menu card can change without a viewport resize.
  const checkOverlap = (pos: { left: number; top: number }): boolean => {
    const layerEl = layerRef.current;
    if (!layerEl) return false;
    const layerRect = layerEl.getBoundingClientRect();
    if (layerRect.width === 0 || layerRect.height === 0) return false;
    const tileLeft = layerRect.left + (pos.left / 100) * layerRect.width - AMBIENT_COVER_MARGIN;
    const tileTop = layerRect.top + (pos.top / 100) * layerRect.height - AMBIENT_COVER_MARGIN;
    const tileRight = tileLeft + AMBIENT_COVER_W;
    const tileBottom = tileTop + AMBIENT_COVER_H;
    return avoidRefs.some(ref => {
      const avoidRect = ref.current?.getBoundingClientRect();
      return avoidRect !== undefined && tileLeft < avoidRect.right && tileRight > avoidRect.left && tileTop < avoidRect.bottom && tileBottom > avoidRect.top;
    });
  };

  return (
    <div className="ambient-layer" ref={layerRef}>
      {AMBIENT_SLOTS.map((slot, i) => (
        <AmbientTile
          key={i}
          slot={slot}
          index={i}
          forceDespawn={forceDespawn}
          checkOverlap={checkOverlap}
          catching={catching}
          onPick={(cycle, tile) => pick(i, cycle, tile)}
          getOnScreen={() => [...shown.current].filter(([slotIndex]) => slotIndex !== i).map(([, tile]) => tile)}
          onShow={tile => (tile === null ? shown.current.delete(i) : shown.current.set(i, tile))}
          onRegister={collect => (collect ? collectors.current.set(i, collect) : collectors.current.delete(i))}
        />
      ))}
    </div>
  );
}
