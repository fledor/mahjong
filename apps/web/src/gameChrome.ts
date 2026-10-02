import { createContext, useContext } from "react";
import type { Action, GameState, Seat, TileId } from "@mahjong/rules-engine";
import type { LobbySeat } from "@mahjong/protocol";
import type { DiscardFlashState } from "./useDiscardFlash";

/* Display preferences and screen-level actions shared by the menu and both boards. */
export interface GameChrome {
  showTileLabels: boolean;
  toggleTileLabels: () => void;
  muted: boolean;
  toggleMuted: () => void;
  fullscreen: { supported: boolean; active: boolean; toggle: () => void };
  openInfo: () => void;
  openLeaveConfirm: () => void;
  leaveGame: () => void;
}

export const GameChromeContext = createContext<GameChrome | null>(null);

export function useGameChrome(): GameChrome {
  const chrome = useContext(GameChromeContext);
  if (!chrome) throw new Error("useGameChrome needs a GameChromeContext provider");
  return chrome;
}

/* The game as one board shows it, shared by every layout. */
export interface BoardProps {
  game: GameState;
  mySeat: Seat;
  dispatch: (action: Action) => void;
  onDiscard: (tile: TileId, origin?: { x: number; y: number }) => void;
  flash: DiscardFlashState | null;
  lobbySeats?: (LobbySeat | null)[];
  deadlineAt: number | null;
  /* Tutorial progress, highlighted tiles and the single discard the current step allows. */
  tutorial: { stepIndex: number; stepCount: number; tiles: ReadonlySet<TileId> | null; discardable: ReadonlySet<TileId> | null } | null;
}
