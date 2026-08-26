import { TILE_TYPE_COUNT, TileId } from "./tiles.js";
import { calculateShanten } from "./shanten.js";
import { Action, GameState, PlayerState, Seat, getLegalActions } from "./game.js";

export function bestDiscard(player: PlayerState): TileId | null {
  const exposedMelds = player.melds.length;
  let best: TileId | null = null;
  let bestShanten = Infinity;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! === 0) continue;
    const reduced = Uint8Array.from(player.concealed);
    reduced[tile]!--;
    const shanten = calculateShanten(reduced, exposedMelds);
    if (shanten < bestShanten) {
      bestShanten = shanten;
      best = tile;
    }
  }
  return best;
}

const BOT_CLAIM_CHANCE = 0.5;

export function needsAutoAction(state: GameState, isBotSeat: (seat: Seat) => boolean): boolean {
  switch (state.phase) {
    case "draw":
      return true;
    case "discard":
      return isBotSeat(state.current);
    case "claim":
      return state.pendingClaim !== null && isBotSeat(state.pendingClaim.seat);
    case "won":
    case "draw-game":
      return false;
  }
}

export function autoAction(state: GameState): Action {
  const legal = getLegalActions(state);

  if (state.phase === "discard") {
    const zimo = legal.find((a) => a.type === "zimo");
    if (zimo) return zimo;
    const flowerWin = legal.find((a) => a.type === "flower-win");
    if (flowerWin) return flowerWin;
    const gangs = legal.filter((a) => a.type === "gang");
    if (gangs.length > 0) return gangs[0]!;
  }

  if (state.phase === "claim" && state.pendingClaim) {
    const claims = legal.filter((a) => a.type === "claim");
    if (claims.length > 0) {
      if (state.pendingClaim.type === "hu" || state.pendingClaim.type === "gang") {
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

  const best = bestDiscard(state.players[state.current]!);
  if (best !== null) return { type: "discard", tile: best };

  const discards = legal.filter((a) => a.type === "discard");
  return discards[Math.floor(Math.random() * discards.length)]!;
}
