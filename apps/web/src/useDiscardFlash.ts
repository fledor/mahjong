import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { GameState, Seat, TileId } from "@mahjong/rules-engine";
import { DISCARD_SOUND_DELAY_MS, FLASH_DURATION_MS } from "./boardLayout";
import { playDiscardSound } from "./sound";

export interface DiscardFlashState {
  seat: Seat;
  tile: TileId;
  /* The discard counter, so consecutive identical discards still animate separately. */
  key: number;
  index: number;
  startX?: number;
  startY?: number;
}

/* Animate each new discard into its zone and play its sound on landing. A claimed tile cancels
 * its flash. `setOrigin` records where the viewer's own discard left the hand. */
export function useDiscardFlash(game: GameState, mySeat: Seat) {
  const originRef = useRef<{ x: number; y: number } | null>(null);
  const [flash, setFlash] = useState<DiscardFlashState | null>(null);
  const seenDiscards = useRef(game.discards);
  // Hide the destination tile before paint so it cannot appear before the animation starts.
  useLayoutEffect(() => {
    if (game.discards > seenDiscards.current && game.lastDiscard) {
      const { seat, tile } = game.lastDiscard;
      const origin = seat === mySeat ? originRef.current : null;
      originRef.current = null;
      setFlash({ seat, tile, key: game.discards, index: game.players[seat]!.discards.length - 1, startX: origin?.x, startY: origin?.y });
      // Each discard's sound lands with its own tile, even when discards follow quickly.
      setTimeout(playDiscardSound, DISCARD_SOUND_DELAY_MS);
    }
    seenDiscards.current = game.discards;
  }, [game.discards, game.lastDiscard, game.players, mySeat]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), FLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  const live = flash !== null && game.players[flash.seat]!.discards.length > flash.index ? flash : null;
  const setOrigin = (origin: { x: number; y: number } | null) => {
    originRef.current = origin;
  };
  return { flash: live, setOrigin };
}
