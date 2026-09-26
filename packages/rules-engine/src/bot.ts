import { bestMcrDiscard, mcrClaimHasQualifiedWait } from "./mcr-bot.js";
import { TILE_TYPE_COUNT, TileId } from "./tiles.js";
import { calculateShanten, calculateWenzhouShanten } from "./shanten.js";
import { isWildcard } from "./wenzhou.js";
import { Action, GameState, PlayerState, Ruleset, Seat, currentlyOfferedClaims, getLegalActions } from "./game.js";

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

export function autoActingSeats(state: GameState, isBotSeat: (seat: Seat) => boolean): Seat[] {
  switch (state.phase) {
    case "maidi":
      if (state.maidiActive === null) {
        return isBotSeat(state.dealer) ? [state.dealer] : [];
      }
      return state.dingdiPending.filter(isBotSeat);
    case "draw":
      return [state.current];
    case "flower":
    case "discard":
      return isBotSeat(state.current) ? [state.current] : [];
    case "claim":
      return currentlyOfferedClaims(state.openClaims)
        .map((c) => c.seat)
        .filter(isBotSeat);
    case "won":
    case "draw-game":
      return [];
  }
}

const BOT_MAIDI_CHANCE = 0.3;
const BOT_DINGDI_CHANCE = 0.5;

export function autoAction(state: GameState, seat: Seat): Action {
  const legal = getLegalActions(state, seat);
  if (state.phase === "flower") return legal.find(action => action.type === "replace-flower") ?? legal[0]!;

  if (state.phase === "maidi") {
    if (state.maidiActive === null) {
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

  const discardTiles = legal.filter((a) => a.type === "discard").map((a) => a.tile);
  const best = state.ruleset === "mcr" ? bestMcrDiscard(state, seat, discardTiles) : bestDiscard(state.players[state.current]!, state.ruleset, state.jokerTile, discardTiles);
  if (best !== null) return { type: "discard", tile: best };

  return { type: "discard", tile: discardTiles[Math.floor(Math.random() * discardTiles.length)]! };
}
