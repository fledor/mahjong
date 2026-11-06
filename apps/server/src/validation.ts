import { isMatchConfig, type ClientMessage } from "@mahjong/protocol";

const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const integer = (v: unknown, min: number, max: number) => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;
const tile = (v: unknown) => integer(v, 0, 33);

export function isClientMessage(v: unknown): v is ClientMessage {
  if (!object(v)) return false;
  const name = () => typeof v.name === "string" && v.name.trim().length > 0 && v.name.length <= 16;
  const code = () => typeof v.code === "string" && /^\d{5}$/.test(v.code);
  switch (v.type) {
    case "createRoom": return name();
    case "joinRoom": return name() && code();
    case "reconnect": return code() && integer(v.seat, 0, 3) && typeof v.token === "string" && /^[\da-f-]{36}$/.test(v.token);
    case "leaveRoom":
    case "nextHand":
    case "returnToLobby": return true;
    case "startGame":
    case "updateConfig": return isMatchConfig(v.config);
    case "action": {
      const a = v.action;
      if (!object(a)) return false;
      switch (a.type) {
        case "replace-flower": case "discard-flower":
        case "draw": case "zimo": case "flower-win": case "pass":
        case "maidi": case "skip-maidi": case "dingdi": case "skip-dingdi": return true;
        case "discard": return tile(a.tile);
        case "gang": return tile(a.tile) && typeof a.added === "boolean";
        case "claim": return Array.isArray(a.meld) && a.meld.length <= 4 && a.meld.every(tile);
        default: return false;
      }
    }
    default: return false;
  }
}
