import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { TileId } from "@mahjong/rules-engine";

const LONG_PRESS_MS = 300;
const TOUCH_DRAG_PX = 14;
const MOUSE_DRAG_PX = 6;
export const TILE_RETURN_MS = 220;

export interface TileDragState {
  tile: TileId;
  pos: { x: number; y: number; w: number; h: number; returning: boolean };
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
}: {
  onTap: (tile: TileId) => void;
  onDrop: (tile: TileId, clientX: number, clientY: number) => boolean;
  onDragStart?: (tile: TileId) => void;
  onDragEnd?: () => void;
}) {
  const [drag, setDrag] = useState<TileDragState | null>(null);
  const phase = useRef<"idle" | "pressed" | "dragging">("idle");
  const activeTile = useRef<TileId | null>(null);
  const start = useRef<StartInfo | null>(null);
  const started = useRef(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // A rejected drop's return animation must be flushable by the next gesture, not clobbered by it.
  const pendingSnap = useRef<{ timer: ReturnType<typeof setTimeout>; finish: () => void } | null>(null);

  const clearPressTimer = () => {
    if (pressTimer.current !== null) {
      clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const flushPendingSnap = () => {
    if (pendingSnap.current) {
      clearTimeout(pendingSnap.current.timer);
      const { finish } = pendingSnap.current;
      pendingSnap.current = null;
      finish();
    }
  };

  const reset = useCallback(() => {
    clearPressTimer();
    flushPendingSnap();
    phase.current = "idle";
    activeTile.current = null;
    start.current = null;
    setDrag(null);
    if (started.current) {
      started.current = false;
      onDragEnd?.();
    }
  }, [onDragEnd]);

  const beginDrag = useCallback(
    (tile: TileId, s: StartInfo, clientX: number, clientY: number) => {
      phase.current = "dragging";
      started.current = true;
      setDrag({
        tile,
        pos: {
          x: s.originX + (clientX - s.pointerX),
          y: s.originY + (clientY - s.pointerY),
          w: s.w,
          h: s.h,
          returning: false,
        },
      });
      onDragStart?.(tile);
    },
    [onDragStart],
  );

  const handlers = useCallback(
    (tile: TileId) => ({
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          return;
        }
        flushPendingSnap();
        const rect = e.currentTarget.getBoundingClientRect();
        start.current = {
          pointerId: e.pointerId,
          pointerX: e.clientX,
          pointerY: e.clientY,
          originX: rect.left + rect.width / 2,
          originY: rect.top + rect.height / 2,
          w: rect.width,
          h: rect.height,
        };
        activeTile.current = tile;
        phase.current = "pressed";
        clearPressTimer();
        if (e.pointerType !== "mouse") {
          pressTimer.current = setTimeout(() => {
            if (phase.current === "pressed" && activeTile.current === tile && start.current) {
              beginDrag(tile, start.current, start.current.pointerX, start.current.pointerY);
            }
          }, LONG_PRESS_MS);
        }
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        const s = start.current;
        if (activeTile.current !== tile || !s || s.pointerId !== e.pointerId) return;
        if (phase.current === "pressed") {
          const dist = Math.hypot(e.clientX - s.pointerX, e.clientY - s.pointerY);
          const threshold = e.pointerType === "mouse" ? MOUSE_DRAG_PX : TOUCH_DRAG_PX;
          if (dist > threshold) beginDrag(tile, s, e.clientX, e.clientY);
        } else if (phase.current === "dragging") {
          setDrag((d) =>
            d
              ? {
                  ...d,
                  pos: { ...d.pos, x: s.originX + (e.clientX - s.pointerX), y: s.originY + (e.clientY - s.pointerY), returning: false },
                }
              : d,
          );
        }
      },
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
        const s = start.current;
        if (activeTile.current !== tile || !s || s.pointerId !== e.pointerId) return;
        if (phase.current === "pressed") {
          reset();
          onTap(tile);
        } else if (phase.current === "dragging") {
          const accepted = onDrop(tile, e.clientX, e.clientY);
          if (accepted) {
            reset();
          } else {
            phase.current = "idle";
            activeTile.current = null;
            start.current = null;
            setDrag((d) => (d ? { ...d, pos: { ...d.pos, x: s.originX, y: s.originY, returning: true } } : d));
            const finish = () => {
              setDrag((d) => (d && d.tile === tile ? null : d));
              if (started.current) {
                started.current = false;
                onDragEnd?.();
              }
            };
            pendingSnap.current = { timer: setTimeout(finish, TILE_RETURN_MS), finish };
          }
        }
      },
      onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => {
        if (activeTile.current !== tile || start.current?.pointerId !== e.pointerId) return;
        reset();
      },
    }),
    [onTap, onDrop, reset, beginDrag, onDragEnd],
  );

  return { drag, handlers, cancel: reset };
}
