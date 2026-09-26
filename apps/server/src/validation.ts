import { SIMPLIFIED_WENZHOU_RULES } from "@mahjong/rules-engine";
import type { ClientMessage } from "@mahjong/protocol";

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
    case "nextHand": return true;
    case "startGame": {
      const c = v.config;
      return object(c) && (c.ruleset === "hongkong" || c.ruleset === "wenzhou" || c.ruleset === "mcr") &&
        integer(c.minFan, 0, c.ruleset === "mcr" ? 8 : 5) && integer(c.gameLengthRounds, 0, 8) &&
        (c.fanCap === undefined || [5, 8, 10, 13].includes(c.fanCap as number)) &&
        integer(c.timeBankSeconds, 5, 60) && integer(c.timeBankIncrementSeconds, 0, 10) &&
        ["useFlowers", "noFlowersBonus", "halfSpicy", "consecutiveDealerBonus", "timersEnabled"].every(k => typeof c[k] === "boolean") &&
        object(c.wenzhouRules) && Object.keys(SIMPLIFIED_WENZHOU_RULES).every(k => {
          const value = (c.wenzhouRules as Record<string, unknown>)[k];
          return (k === "allowWildcardGangUpgrade" && value === undefined) || typeof value === "boolean";
        });
    }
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
