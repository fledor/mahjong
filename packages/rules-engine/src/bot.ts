import { DEFAULT_BOT_LEVEL, MCR_NOISE, type BotLevel, type BotNoise } from "./bot-levels.js";
import { chooseRanked } from "./bot-support.js";
import { CLASSICAL_LEVEL_STYLES, bestClassicalDiscard, classicalClaim, type ClassicalStyle } from "./classical-bot.js";
import { HONGKONG_LEVEL_STYLES, bestHongKongDiscard, hongKongClaim, type HongKongStyle } from "./hongkong-bot.js";
import { mcrClaimHasQualifiedWait, rankMcrDiscards } from "./mcr-bot.js";
import { WENZHOU_LEVEL_STYLES, bestWenzhouDiscard, wenzhouClaim, wenzhouFinishChance, type WenzhouStyle } from "./wenzhou-bot.js";
import { actingSeats, getLegalActions } from "./actions.js";
import { currentlyOfferedClaims } from "./claims.js";
import type { Action, GameState, Seat } from "./state.js";

/* Draws are automatic for every seat; other decisions are automatic for bot seats. */
export function autoActingSeats(state: GameState, isBotSeat: (seat: Seat) => boolean): Seat[] {
  return actingSeats(state).filter((seat) => state.phase === "draw" || isBotSeat(seat));
}

export interface BotOptions {
  level?: BotLevel;
  /* Replaces Math.random so seeded benchmarks reproduce bot choices. */
  rng?: () => number;
  /* Overrides for the level's tuning. */
  hongKongStyle?: Partial<HongKongStyle>;
  wenzhouStyle?: Partial<WenzhouStyle>;
  classicalStyle?: Partial<ClassicalStyle>;
}

interface Tuning {
  hongKong: HongKongStyle;
  wenzhou: WenzhouStyle;
  classical: ClassicalStyle;
  mcr: BotNoise;
  rng: () => number;
}

function tuningFor({ level = DEFAULT_BOT_LEVEL, rng = Math.random, hongKongStyle, wenzhouStyle, classicalStyle }: BotOptions): Tuning {
  return {
    hongKong: { ...HONGKONG_LEVEL_STYLES[level], ...hongKongStyle },
    wenzhou: { ...WENZHOU_LEVEL_STYLES[level], ...wenzhouStyle },
    classical: { ...CLASSICAL_LEVEL_STYLES[level], ...classicalStyle },
    mcr: MCR_NOISE[level],
    rng,
  };
}

export function autoAction(state: GameState, seat: Seat, options: BotOptions = {}): Action {
  const tuning = tuningFor(options);
  const legal = getLegalActions(state, seat);
  if (state.phase === "flower") return legal.find(action => action.type === "replace-flower") ?? legal[0]!;

  if (state.phase === "maidi") {
    if (state.ruleset !== "wenzhou") return legal[0]!;
    const chance = wenzhouFinishChance(state, seat, tuning.wenzhou);
    if (state.wenzhou.maidiActive !== null) return chance >= tuning.wenzhou.counterThreshold ? { type: "dingdi" } : { type: "skip-dingdi" };
    return chance >= tuning.wenzhou.stakeThreshold ? { type: "maidi" } : { type: "skip-maidi" };
  }

  if (state.phase === "discard") {
    const zimo = legal.find((a) => a.type === "zimo");
    if (zimo) return zimo;
    const flowerWin = legal.find((a) => a.type === "flower-win");
    if (flowerWin) return flowerWin;
    const gangs = legal.filter((a) => a.type === "gang");
    if (gangs.length > 0) return gangs[0]!;
  }

  if (state.phase === "claim") {
    const own = currentlyOfferedClaims(state.openClaims).find((c) => c.seat === seat);
    const claims = legal.filter((a) => a.type === "claim");
    if (own && claims.length > 0) {
      if (own.type === "hu" || own.type === "gang") {
        return claims[0]!;
      }
      if (state.ruleset === "mcr") {
        const qualified = claims.find(action => action.type === "claim" && mcrClaimHasQualifiedWait(state, seat, action.meld));
        if (qualified && tuning.rng() >= tuning.mcr.claimMissRate) return qualified;
      } else if (state.ruleset === "hongkong") {
        const claim = hongKongClaim(state, seat, claims.filter((a) => a.type === "claim"), tuning.hongKong, tuning.rng);
        if (claim) return claim;
      } else if (state.ruleset === "classical") {
        const claim = classicalClaim(state, seat, claims.filter((a) => a.type === "claim"), tuning.classical, tuning.rng);
        if (claim) return claim;
      } else if (state.ruleset === "wenzhou") {
        const claim = wenzhouClaim(state, seat, claims.filter((a) => a.type === "claim"), own.type === "chi" ? "chi" : "peng", tuning.wenzhou, tuning.rng);
        if (claim) return claim;
      }
    }
    const pass = legal.find((a) => a.type === "pass");
    if (pass) return pass;
  }

  const draw = legal.find((a) => a.type === "draw");
  if (draw) return draw;
  return chooseDiscard(state, seat, legal, tuning);
}

/* Legal discards already reflect Wenzhou's joker and honor restrictions. */
function chooseDiscard(state: GameState, seat: Seat, legal: Action[], tuning: Tuning = tuningFor({})): Action {
  const discardTiles = legal.filter((a) => a.type === "discard").map((a) => a.tile);
  const best = state.ruleset === "mcr"
    ? chooseRanked(rankMcrDiscards(state, seat, discardTiles), tuning.mcr, tuning.rng)?.tile ?? null
    : state.ruleset === "hongkong"
    ? bestHongKongDiscard(state, seat, discardTiles, tuning.hongKong, tuning.rng)
    : state.ruleset === "classical"
    ? bestClassicalDiscard(state, seat, discardTiles, tuning.classical, tuning.rng)
    : bestWenzhouDiscard(state, seat, discardTiles, tuning.wenzhou, tuning.rng);
  return { type: "discard", tile: best ?? discardTiles[0]! };
}

/* A timed-out player still takes an available win, but otherwise makes no optional choice: claims
 * pass, stakes stay unraised, a flower is replaced and the bot's discard is played. */
export function timeoutAction(state: GameState, seat: Seat): Action {
  const legal = getLegalActions(state, seat);
  const own = state.phase === "claim" ? state.openClaims.find((c) => c.seat === seat) : undefined;
  const win = legal.find((a) => a.type === "zimo" || a.type === "flower-win" || (a.type === "claim" && own?.type === "hu"));
  if (win) return win;
  const passive = legal.find((a) =>
    a.type === "pass" || a.type === "skip-maidi" || a.type === "skip-dingdi" || a.type === "replace-flower" || a.type === "draw");
  return passive ?? legal.find((a) => a.type === "discard-flower") ?? chooseDiscard(state, seat, legal);
}
