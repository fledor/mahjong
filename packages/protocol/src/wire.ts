import type { GameState } from "@mahjong/rules-engine";

export function jsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Uint8Array) return Array.from(value);
  return value;
}

export function reviveGameState(raw: GameState): GameState {
  return {
    ...raw,
    players: raw.players.map((p) => ({ ...p, concealed: Uint8Array.from(p.concealed) })),
  };
}
