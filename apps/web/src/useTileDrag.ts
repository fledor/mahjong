import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { TileId } from "@mahjong/rules-engine";

const LONG_PRESS_MS = 300;
const TOUCH_DRAG_PX = 14;
const MOUSE_DRAG_PX = 6;
const TILE_RETURN_MS = 220;
const TILE_RETURN_EASE = "cubic-bezier(0.34, 1.56, 0.64, 1)";

export interface DraggedTile {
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
}: {
  onTap: (tile: TileId) => void;
  onDrop: (tile: TileId, clientX: number, clientY: number) => boolean;
  onDragStart?: (tile: TileId) => void;
  onDragEnd?: () => void;
}) {
  const [drag, setDrag] = useState<DraggedTile | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(false);
  const setCollapsedBoth = (value: boolean) => {
    if (collapsedRef.current === value) return;
    collapsedRef.current = value;
    setCollapsed(value);
  };

  const phase = useRef<"idle" | "pressed" | "dragging">("idle");
  const activeKey = useRef<number | null>(null);
  const start = useRef<StartInfo | null>(null);
  const started = useRef(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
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
      onDragStart?.(tile);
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
          const dx = e.clientX - s.originX;
          const dy = e.clientY - s.originY;
          setCollapsedBoth(Math.abs(dx) > s.w / 2 || Math.abs(dy) > s.h / 2);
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
          const wasCollapsed = collapsedRef.current;
          const el = cloneEl.current;
          if (el) {
            el.style.transition = `transform ${TILE_RETURN_MS}ms ${TILE_RETURN_EASE}`;
            el.style.transform = `translate3d(${s.originX - s.w / 2}px, ${s.originY - s.h / 2}px, 0)`;
          }
          const timers: ReturnType<typeof setTimeout>[] = [];
          if (wasCollapsed) {
            const dist = Math.max(1, Math.hypot(e.clientX - s.originX, e.clientY - s.originY));
            const threshold = s.w / 2;
            const expandFrac = Math.max(0, 1 - threshold / dist);
            timers.push(setTimeout(() => setCollapsedBoth(false), TILE_RETURN_MS * expandFrac));
          }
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
    [onTap, onDrop, reset, beginDrag, onDragEnd],
  );

  return { drag, collapsed, handlers, cancel: reset, cloneRef: setCloneRef };
}
