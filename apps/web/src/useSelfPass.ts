import { useState } from "react";
import type { GameState } from "@mahjong/rules-engine";

/* Declining a zimo, flower win, or gang is local: the player simply discards instead. The choice
 * lasts until the wall or discards change, so a gang's replacement draw offers options again. */
export function useSelfPass(game: GameState): [boolean, () => void] {
  const turn = `${game.handNumber}:${game.discards}:${game.wallIndex}:${game.replacementDraws}`;
  const [passedTurn, setPassedTurn] = useState<string | null>(null);
  return [passedTurn === turn, () => setPassedTurn(turn)];
}
