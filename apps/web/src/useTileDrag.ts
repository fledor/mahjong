import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { TileId } from "@mahjong/rules-engine";

const LONG_PRESS_MS = 300;
const TOUCH_DRAG_PX = 14;
const MOUSE_DRAG_PX = 6;
const TILE_RETURN_MS = 220;
// No overshoot: a returning tile that swings past its slot looks glitchy.
const TILE_RETURN_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export interface HandTilePosition {
  index: number;
  centerX: number;
  top: number;
  bottom: number;
}

/* Snapshot tile positions once at drag start; see nearestHandIndex. */
export function captureHandPositions(): HandTilePosition[] {
  const positions: HandTilePosition[] = [];
  for (const el of document.querySelectorAll<HTMLElement>("[data-hand-index]")) {
    const r = el.getBoundingClientRect();
    positions.push({ index: Number(el.dataset.handIndex), centerX: r.left + r.width / 2, top: r.top, bottom: r.bottom });
  }
  positions.sort((a, b) => a.index - b.index);
  return positions;
}

/* How much closer a challenger must be to take the hover target. Without it, a cursor on a
 * boundary flips the target on every move and interrupts the slot transitions. */
const HOVER_HYSTERESIS_PX = 20;

/* Nearest-center matching against the drag-start snapshot, corrected for the two shifts the drag
 * causes. Re-measuring the live DOM would feed back on itself as gaps open and close.
 * - The origin slot is closed, so tiles after it shift left by one tile width. It is never a target.
 * - A spacer opens before the previous hover target, so that tile and those after it shift right.
 *   It remains a candidate so hysteresis can keep it. */
export function nearestHandIndex(
  original: HandTilePosition[],
  originIndex: number,
  prevHoverIndex: number | null,
  insertionStep: number,
  clientX: number,
  clientY: number,
): number | null {
  const originPos = original.findIndex((p) => p.index === originIndex);
  const removalStep =
    originPos !== -1 && original[originPos + 1] ? original[originPos + 1]!.centerX - original[originPos]!.centerX : 0;
  const hoverPos = prevHoverIndex === null ? -1 : original.findIndex((p) => p.index === prevHoverIndex);

  let best: number | null = null;
  let bestDist = Infinity;
  let prevDist: number | null = null;
  for (let i = 0; i < original.length; i++) {
    const p = original[i]!;
    if (p.index === originIndex) continue;
    let shift = 0;
    if (originPos !== -1 && i > originPos) shift -= removalStep;
    if (hoverPos !== -1 && i >= hoverPos) shift += insertionStep;
    const adjustedX = p.centerX + shift;
    const height = p.bottom - p.top;
    if (clientY < p.top - height || clientY > p.bottom + height) continue;
    const dist = Math.abs(clientX - adjustedX);
    if (p.index === prevHoverIndex) prevDist = dist;
    if (dist < bestDist) {
      bestDist = dist;
      best = p.index;
    }
  }
  if (prevDist !== null && best !== prevHoverIndex && prevDist - bestDist < HOVER_HYSTERESIS_PX) {
    return prevHoverIndex;
  }
  return best;
}

export interface DraggedTile {
  // Index, not TileId: duplicates share an id.
  key: number;
  tile: TileId;
  w: number;
  h: number;
}

interface StartInfo {
  pointerId: number;
  pointerX: number;
  pointerY: number;
  originX: number;
  originY: number;
  w: number;
  h: number;
}

export function useTileDrag({
  onTap,
  onDrop,
  onDragStart,
  onDragEnd,
  getHoverIndex,
}: {
  onTap: (tile: TileId) => void;
  onDrop: (tile: TileId, clientX: number, clientY: number) => boolean;
  onDragStart?: (tile: TileId, key: number) => void;
  onDragEnd?: () => void;
  // The slot the pointer is over, opened as a drop preview. Nothing reorders until the drop.
  getHoverIndex?: (clientX: number, clientY: number, prevHoverIndex: number | null) => number | null;
}) {
  const [drag, setDrag] = useState<DraggedTile | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(false);
  const setCollapsedBoth = (value: boolean) => {
    if (collapsedRef.current === value) return;
    collapsedRef.current = value;
    setCollapsed(value);
  };
  const [hoverGapIndex, setHoverGapIndex] = useState<number | null>(null);
  const hoverGapIndexRef = useRef<number | null>(null);
  const setHoverGapIndexBoth = (value: number | null) => {
    if (hoverGapIndexRef.current === value) return;
    hoverGapIndexRef.current = value;
    setHoverGapIndex(value);
  };

  const phase = useRef<"idle" | "pressed" | "dragging">("idle");
  const activeKey = useRef<number | null>(null);
  const start = useRef<StartInfo | null>(null);
  const started = useRef(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The clone is positioned through the DOM to avoid re-rendering on every pointermove.
  const livePos = useRef<{ x: number; y: number } | null>(null);
  const cloneEl = useRef<HTMLDivElement | null>(null);
  // A rejected drop's return animation must be flushable by the next gesture, not clobbered by it.
  const pendingSnap = useRef<{ timers: ReturnType<typeof setTimeout>[]; finish: () => void } | null>(null);

  const clearPressTimer = () => {
    if (pressTimer.current !== null) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const flushPendingSnap = () => {
    if (pendingSnap.current) {
      pendingSnap.current.timers.forEach(clearTimeout);
      const { finish } = pendingSnap.current;
      pendingSnap.current = null;
      finish();
    }
  };

  const reset = useCallback(() => {
    clearPressTimer();
    flushPendingSnap();
    phase.current = "idle";
    activeKey.current = null;
    start.current = null;
    livePos.current = null;
    setCollapsedBoth(false);
    setHoverGapIndexBoth(null);
    setDrag(null);
    if (started.current) {
      started.current = false;
      onDragEnd?.();
    }
  }, [onDragEnd]);

  const applyClonePosition = (x: number, y: number) => {
    livePos.current = { x, y };
    const el = cloneEl.current;
    const s = start.current;
    if (el && s) el.style.transform = `translate3d(${x - s.w / 2}px, ${y - s.h / 2}px, 0)`;
  };

  // Applies the known position when the clone mounts, so it doesn't flash at the origin.
  const setCloneRef = useCallback((el: HTMLDivElement | null) => {
    cloneEl.current = el;
    if (el && livePos.current && start.current) {
      el.style.transition = "none";
      const { x, y } = livePos.current;
      const { w, h } = start.current;
      el.style.transform = `translate3d(${x - w / 2}px, ${y - h / 2}px, 0)`;
    }
  }, []);

  const beginDrag = useCallback(
    (key: number, tile: TileId, s: StartInfo, clientX: number, clientY: number) => {
      phase.current = "dragging";
      started.current = true;
      setCollapsedBoth(false);
      setDrag({ key, tile, w: s.w, h: s.h });
      applyClonePosition(clientX, clientY);
      onDragStart?.(tile, key);
    },
    [onDragStart],
  );

  const handlers = useCallback(
    (key: number, tile: TileId) => ({
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          return;
        }
        flushPendingSnap();
        // Measure without the hover lift, or the return flight would aim a few pixels high. The
        // transition is disabled too, so the cleared transform takes effect before the read.
        const originalTransition = e.currentTarget.style.transition;
        const originalTransform = e.currentTarget.style.transform;
        e.currentTarget.style.transition = "none";
        e.currentTarget.style.transform = "none";
        const rect = e.currentTarget.getBoundingClientRect();
        e.currentTarget.style.transform = originalTransform;
        e.currentTarget.style.transition = originalTransition;
        start.current = {
          pointerId: e.pointerId,
          pointerX: e.clientX,
          pointerY: e.clientY,
          originX: rect.left + rect.width / 2,
          originY: rect.top + rect.height / 2,
          w: rect.width,
          h: rect.height,
        };
        activeKey.current = key;
        phase.current = "pressed";
        clearPressTimer();
        if (e.pointerType !== "mouse") {
          pressTimer.current = setTimeout(() => {
            if (phase.current === "pressed" && activeKey.current === key && start.current) {
              beginDrag(key, tile, start.current, start.current.pointerX, start.current.pointerY);
            }
          }, LONG_PRESS_MS);
        }
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        const s = start.current;
        if (activeKey.current !== key || !s || s.pointerId !== e.pointerId) return;
        if (phase.current === "pressed") {
          const dist = Math.hypot(e.clientX - s.pointerX, e.clientY - s.pointerY);
          const threshold = e.pointerType === "mouse" ? MOUSE_DRAG_PX : TOUCH_DRAG_PX;
          if (dist > threshold) beginDrag(key, tile, s, e.clientX, e.clientY);
        } else if (phase.current === "dragging") {
          applyClonePosition(e.clientX, e.clientY);
          // Collapse the slot only once the tile has mostly left its footprint.
          const dx = e.clientX - s.originX;
          const dy = e.clientY - s.originY;
          const pastThreshold = Math.abs(dx) > s.w / 2 || Math.abs(dy) > s.h / 2;
          setCollapsedBoth(pastThreshold);
          const prevHoverGapIndex = hoverGapIndexRef.current;
          const hovered = pastThreshold ? (getHoverIndex?.(e.clientX, e.clientY, prevHoverGapIndex) ?? null) : null;
          setHoverGapIndexBoth(hovered === key ? null : hovered);
        }
      },
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
        const s = start.current;
        if (activeKey.current !== key || !s || s.pointerId !== e.pointerId) return;
        if (phase.current === "pressed") {
          reset();
          onTap(tile);
        } else if (phase.current === "dragging") {
          const accepted = onDrop(tile, e.clientX, e.clientY);
          if (accepted) {
            reset();
            return;
          }
          phase.current = "idle";
          activeKey.current = null;
          // Reopen the slot alongside the return flight. The clone covers the regrowing tile, so the
          // two read as one motion rather than a landing followed by a second reflow.
          setHoverGapIndexBoth(null);
          setCollapsedBoth(false);
          const el = cloneEl.current;
          if (el) {
            el.style.transition = `transform ${TILE_RETURN_MS}ms ${TILE_RETURN_EASE}`;
            el.style.transform = `translate3d(${s.originX - s.w / 2}px, ${s.originY - s.h / 2}px, 0)`;
          }
          const timers: ReturnType<typeof setTimeout>[] = [];
          const finish = () => {
            start.current = null;
            livePos.current = null;
            setDrag(null);
            if (started.current) {
              started.current = false;
              onDragEnd?.();
            }
          };
          timers.push(setTimeout(finish, TILE_RETURN_MS));
          pendingSnap.current = { timers, finish };
        }
      },
      onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
        if (activeKey.current !== key || start.current?.pointerId !== e.pointerId) return;
        reset();
      },
    }),
    [onTap, onDrop, reset, beginDrag, onDragEnd, getHoverIndex],
  );

  return { drag, collapsed, hoverGapIndex, handlers, cancel: reset, attachClone: setCloneRef };
}
