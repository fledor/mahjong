import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { playClickSound, playDiscardSound } from "./sound";
import type { AmbientCatch } from "./AmbientTileLayer";
import { EMPTY_CATCH, FIRST_FLOWER, IDLE_CLEAR_MS, dropSelected, isCatchEmpty, pickCatchTile, selectTile, tickCatch, type CatchState, type SelectedTile } from "./tileCatch";

const BEST_KEY = "mahjong-catch-best";
const WIN_DISPLAY_MS = 120000;
const CATCH_VOLUME = 0.5;

function loadBest(): number {
  try {
    const saved = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

/* Best is the highest MCR point total. */
export function useTileCatch() {
  const [state, setState] = useState<CatchState>(EMPTY_CATCH);
  const [best, setBest] = useState(loadBest);
  // The ambient tiles read the latest state when they spawn, without re-rendering them.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const [boosted, setBoosted] = useState(false);
  const boostTimer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(boostTimer.current), []);

  const active = !isCatchEmpty(state);
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setState(current => tickCatch(current, performance.now())), 1000);
    return () => window.clearInterval(id);
  }, [active]);

  const win = state.win;
  useEffect(() => {
    if (!win) return;
    const id = window.setTimeout(() => setState(EMPTY_CATCH), WIN_DISPLAY_MS);
    return () => window.clearTimeout(id);
  }, [win]);

  const clear = useCallback(() => setState(EMPTY_CATCH), []);

  const handlers = useMemo(() => ({
    onSelect: (pick: SelectedTile): number[] => {
      // Flowers are bonus tiles and do not start the boost.
      if (pick.tile < FIRST_FLOWER) {
        setBoosted(true);
        window.clearTimeout(boostTimer.current);
        boostTimer.current = window.setTimeout(() => setBoosted(false), IDLE_CLEAR_MS);
      }
      const before = stateRef.current;
      const { state: next, consumed } = selectTile(before, pick, performance.now());
      if (next === before) return [];
      stateRef.current = next;
      setState(next);
      if (next.win) {
        const points = next.win.mcr?.points ?? 0;
        setBest(value => Math.max(value, points));
        try { localStorage.setItem(BEST_KEY, String(Math.max(loadBest(), points))); } catch { /* Storage can be unavailable in private browsing. */ }
      }
      if (consumed.length > 0) playDiscardSound(CATCH_VOLUME);
      else playClickSound(CATCH_VOLUME);
      return consumed;
    },
    onGone: (slot: number, cycle: number) => {
      const next = dropSelected(stateRef.current, slot, cycle);
      if (next === stateRef.current) return;
      stateRef.current = next;
      setState(next);
    },
    pickTile: (onScreen: readonly number[]) => pickCatchTile(stateRef.current, onScreen),
  }), []);

  const catching: AmbientCatch = { ...handlers, selected: state.selected, boosted };
  return { state, best, catching, clear };
}
