import { TILE_TYPE_COUNT, TileId } from "./tiles.js";
import { calculateShanten, calculateWenzhouShanten } from "./shanten.js";
import { isWildcard } from "./wenzhou.js";
import { Action, GameState, PlayerState, Ruleset, Seat, currentlyOfferedClaims, getLegalActions } from "./game.js";

export function bestDiscard(
  player: PlayerState,
  ruleset: Ruleset = "hongkong",
  jokerTile: TileId | null = null,
): TileId | null {
  const exposedMelds = player.melds.length;
  let best: TileId | null = null;
  let bestShanten = Infinity;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! === 0) continue;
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
    case "draw":
      return [state.current];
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

export function autoAction(state: GameState, seat: Seat): Action {
  const legal = getLegalActions(state, seat);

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
      if (Math.random() < BOT_CLAIM_CHANCE) {
        return claims[Math.floor(Math.random() * claims.length)]!;
      }
    }
    const pass = legal.find((a) => a.type === "pass");
    if (pass) return pass;
  }

  const draw = legal.find((a) => a.type === "draw");
  if (draw) return draw;

  const best = bestDiscard(state.players[state.current]!, state.ruleset, state.jokerTile);
  if (best !== null) return { type: "discard", tile: best };

  const discards = legal.filter((a) => a.type === "discard");
  return discards[Math.floor(Math.random() * discards.length)]!;
}
