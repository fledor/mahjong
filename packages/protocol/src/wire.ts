import { CLASSICAL_RULES_VERSION, MCR_RULES_VERSION, type GameState } from "@mahjong/rules-engine";

/* Encode Uint8Array values as JSON arrays and restore concealed counts on receipt; native JSON
 * serialization produces numeric-keyed objects instead. */
export function jsonReplacer(_key: string, value: unknown): unknown {
  if (value instanceof Uint8Array) return Array.from(value);
  return value;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/* Reject states from another engine version instead of reinterpreting them. */
function hasRulesetState(raw: Record<string, unknown>): boolean {
  switch (raw.ruleset) {
    case "hongkong":
      return isObject(raw.hongKong);
    case "wenzhou":
      return isObject(raw.wenzhou);
    case "mcr":
      return raw.mcrRulesVersion === MCR_RULES_VERSION;
    case "classical":
      return isObject(raw.classical) && raw.classical.rulesVersion === CLASSICAL_RULES_VERSION;
    default:
      return false;
  }
}

export function reviveGameState(raw: GameState): GameState {
  if (!isObject(raw) || !hasRulesetState(raw) || !("win" in raw) || typeof raw.drewThisTurn !== "boolean" || !Array.isArray(raw.players)) {
    throw new Error("Unsupported game state");
  }
  return { ...raw, players: raw.players.map((p) => ({ ...p, concealed: Uint8Array.from(p.concealed) })) };
}
