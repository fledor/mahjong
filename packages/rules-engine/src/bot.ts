import { bestMcrDiscard, mcrClaimHasQualifiedWait } from "./mcr-bot.js";
import { TILE_TYPE_COUNT, TileId } from "./tiles.js";
import { calculateShanten, calculateWenzhouShanten } from "./shanten.js";
import { isWildcard } from "./wenzhou.js";
import { actingSeats, getLegalActions } from "./actions.js";
import { currentlyOfferedClaims } from "./claims.js";
import type { Action, GameState, PlayerState, Ruleset, Seat } from "./state.js";

export function bestDiscard(
  player: PlayerState,
  ruleset: Ruleset = "hongkong",
  jokerTile: TileId | null = null,
  legalTiles?: readonly TileId[],
): TileId | null {
  const exposedMelds = player.melds.length;
  let best: TileId | null = null;
  let bestShanten = Infinity;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! === 0) continue;
    if (legalTiles && !legalTiles.includes(tile)) continue;
    const reduced = Uint8Array.from(player.concealed);
    reduced[tile]!--;
    const shanten =
      ruleset === "wenzhou"
        ? calculateWenzhouShanten(reduced, jokerTile!, exposedMelds)
        : calculateShanten(reduced, exposedMelds);
    const tiesButPrefersNonWildcard =
      shanten === bestShanten &&
      ruleset === "wenzhou" &&
      best !== null &&
      isWildcard(best, jokerTile!) &&
      !isWildcard(tile, jokerTile!);
    if (shanten < bestShanten || tiesButPrefersNonWildcard) {
      bestShanten = shanten;
      best = tile;
    }
  }
  return best;
}

const BOT_CLAIM_CHANCE = 0.5;

/* Draws are automatic for every seat; other decisions are automatic for bot seats. */
export function autoActingSeats(state: GameState, isBotSeat: (seat: Seat) => boolean): Seat[] {
  return actingSeats(state).filter((seat) => state.phase === "draw" || isBotSeat(seat));
}

const BOT_MAIDI_CHANCE = 0.3;
const BOT_DINGDI_CHANCE = 0.5;

export function autoAction(state: GameState, seat: Seat): Action {
  const legal = getLegalActions(state, seat);
  if (state.phase === "flower") return legal.find(action => action.type === "replace-flower") ?? legal[0]!;

  if (state.phase === "maidi") {
    if (state.ruleset === "wenzhou" && state.wenzhou.maidiActive === null) {
      return Math.random() < BOT_MAIDI_CHANCE ? { type: "maidi" } : { type: "skip-maidi" };
    }
    return Math.random() < BOT_DINGDI_CHANCE ? { type: "dingdi" } : { type: "skip-dingdi" };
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
        if (qualified) return qualified;
      } else if (Math.random() < BOT_CLAIM_CHANCE) {
        return claims[Math.floor(Math.random() * claims.length)]!;
      }
    }
    const pass = legal.find((a) => a.type === "pass");
    if (pass) return pass;
  }

  const draw = legal.find((a) => a.type === "draw");
  if (draw) return draw;
  return chooseDiscard(state, seat, legal);
}

/* Legal discards already reflect Wenzhou's joker and honor restrictions. */
function chooseDiscard(state: GameState, seat: Seat, legal: Action[]): Action {
  const discardTiles = legal.filter((a) => a.type === "discard").map((a) => a.tile);
  const best = state.ruleset === "mcr"
    ? bestMcrDiscard(state, seat, discardTiles)
    : bestDiscard(state.players[state.current]!, state.ruleset, state.ruleset === "wenzhou" ? state.wenzhou.jokerTile : null, discardTiles);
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
