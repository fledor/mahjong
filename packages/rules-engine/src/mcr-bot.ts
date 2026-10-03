import { NO_NOISE } from "./bot-levels.js";
import { chooseRanked } from "./bot-support.js";
import { calculateShanten } from "./shanten.js";
import { KNITTED_SEQUENCES, mcrStructuralWaits } from "./mcr-decomposition.js";
import { scoreMcrHand } from "./mcr-scoring.js";
import { publicCopies } from "./mcr-game.js";
import { seatWindOf, type GameState, type PlayerState, type Seat } from "./state.js";
import type { TileId } from "./tiles.js";

export function mcrShanten(player: PlayerState): number {
  const { concealed, melds } = player;
  let result = calculateShanten(concealed, melds.length, true);
  if (!melds.length) {
    const pairs = Array.from(concealed).reduce((sum, n) => sum + Math.floor(n / 2), 0);
    result = Math.min(result, 6 - pairs);
    for (const sequence of KNITTED_SEQUENCES) {
      const distinct = [...sequence, 27, 28, 29, 30, 31, 32, 33].filter(tile => concealed[tile]! > 0).length;
      result = Math.min(result, 13 - distinct);
    }
  }
  if (melds.length <= 1) {
    for (const sequence of KNITTED_SEQUENCES) {
      const remainder = Uint8Array.from(concealed);
      let missing = 0;
      for (const tile of sequence) {
        if (remainder[tile]! > 0) remainder[tile]!--;
        else missing++;
      }
      if (missing - 1 >= result) continue;
      let overlap = 0;
      for (let pair = 0; pair < 34; pair++) {
        const pairTiles = Math.min(2, remainder[pair]!);
        remainder[pair]! -= pairTiles;
        if (melds.length) overlap = Math.max(overlap, pairTiles);
        else {
          for (let tile = 0; tile < 34; tile++) {
            overlap = Math.max(overlap, pairTiles + Math.min(3, remainder[tile]!));
            if (tile < 27 && tile % 9 <= 6) overlap = Math.max(overlap, pairTiles + Math.min(1, remainder[tile]!) + Math.min(1, remainder[tile + 1]!) + Math.min(1, remainder[tile + 2]!));
          }
        }
        remainder[pair]! += pairTiles;
      }
      result = Math.min(result, missing + (melds.length ? 2 : 5) - overlap - 1);
    }
  }
  return result;
}

function qualifyingOuts(state: GameState, seat: Seat, player: PlayerState): number {
  let outs = 0;
  for (const tile of mcrStructuralWaits(player)) {
    const concealed = Uint8Array.from(player.concealed);
    concealed[tile]!++;
    const result = scoreMcrHand({ concealed, melds: player.melds, context: {
      winningTile: tile, selfDrawn: true, seatWind: seatWindOf(seat, state.dealer), prevalentWind: state.prevalentWind,
      lastTile: publicCopies(state, tile) === 3,
    } });
    if (result?.canWin) outs += Math.max(0, 4 - player.concealed[tile]! - publicCopies(state, tile)
      - player.melds.filter(meld => !meld.exposed).flatMap(meld => meld.tiles).filter(value => value === tile).length);
  }
  return outs;
}

export function rankMcrDiscards(state: GameState, seat: Seat, legalTiles: readonly TileId[]): { tile: TileId; value: number }[] {
  const player = state.players[seat]!;
  const ranked: { tile: TileId; value: number }[] = [];
  for (const tile of legalTiles) {
    const concealed = Uint8Array.from(player.concealed);
    concealed[tile]!--;
    const candidate = { ...player, concealed };
    const distance = mcrShanten(candidate);
    const outs = distance <= 0 ? qualifyingOuts(state, seat, candidate) : 0;
    // An unqualified ready hand needs improvement before it can win.
    const effectiveDistance = distance <= 0 && !outs ? 1 : distance;
    const simples = Array.from(concealed).reduce((sum, count, value) => sum + (value < 27 && value % 9 > 0 && value % 9 < 8 ? count : 0), 0);
    ranked.push({ tile, value: -effectiveDistance * 100 + outs * 2 + simples });
  }
  return ranked;
}

export function bestMcrDiscard(state: GameState, seat: Seat, legalTiles: readonly TileId[]): TileId | null {
  return chooseRanked(rankMcrDiscards(state, seat, legalTiles), NO_NOISE, Math.random)?.tile ?? null;
}

export function mcrClaimHasQualifiedWait(state: GameState, seat: Seat, tiles: TileId[]): boolean {
  if (!state.lastDiscard || tiles.length !== 3) return false;
  const player = state.players[seat]!;
  const concealed = Uint8Array.from(player.concealed);
  concealed[state.lastDiscard.tile]!++;
  for (const tile of tiles) concealed[tile]!--;
  const melds = [...player.melds, { kind: tiles[0] === tiles[1] ? "peng" as const : "chi" as const, tiles, exposed: true }];
  const candidate = { ...player, concealed, melds };
  for (let tile = 0; tile < 34; tile++) {
    if (!concealed[tile]) continue;
    concealed[tile]!--;
    const qualifies = mcrShanten(candidate) <= 0 && qualifyingOuts(state, seat, candidate) > 0;
    concealed[tile]!++;
    if (qualifies) return true;
  }
  return false;
}
