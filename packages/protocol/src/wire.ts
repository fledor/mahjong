import { MCR_RULES_VERSION, type GameState } from "@mahjong/rules-engine";

/* Encode Uint8Array values as JSON arrays and restore concealed counts on receipt; native JSON
 * serialization produces numeric-keyed objects instead. */
export function jsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Uint8Array) return Array.from(value);
  return value;
}

export function reviveGameState(raw: GameState): GameState {
  if (!["hongkong", "wenzhou", "mcr"].includes(raw.ruleset)) throw new Error("Unsupported ruleset");
  if (raw.ruleset === "mcr" && raw.mcrRulesVersion !== MCR_RULES_VERSION) throw new Error("Unsupported MCR rules version");
  return {
    ...raw,
    fanCap: raw.fanCap ?? 8,
    players: raw.players.map((p) => ({ ...p, concealed: Uint8Array.from(p.concealed) })),
  };
}
