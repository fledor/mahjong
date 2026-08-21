import { TILE_TYPE_COUNT, TileId } from "./tiles.js";
import { calculateShanten } from "./shanten.js";
import { PlayerState } from "./game.js";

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
