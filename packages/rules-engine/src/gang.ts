import { completeAddedGang, computeRobbers } from "./claims.js";
import { clonePlayers, type Action, type GameState, type PlayerState, type Seat } from "./state.js";
import { TILE_TYPE_COUNT, type TileId } from "./tiles.js";
import { drawReplacement } from "./wall.js";
import { spendForIdentity } from "./wenzhou.js";

/* The four physical tiles of a concealed gang of `tile`, or null if the hand cannot form it. A
 * Wenzhou gang may spend jokers but needs a real tile to anchor its identity. */
function concealedGangTiles(state: GameState, player: PlayerState, tile: TileId): TileId[] | null {
  if (state.ruleset !== "wenzhou") return player.concealed[tile]! >= 4 ? [tile, tile, tile, tile] : null;
  if (player.concealed[tile]! < 1) return null;
  return spendForIdentity(player.concealed, tile, 4, state.wenzhou.jokerTile);
}

/* The physical tile that promotes the exposed peng of `tile`. A held Wenzhou joker qualifies only
 * under the joker-promotion house rule without `noWildcardClaims`. */
function addedGangTile(state: GameState, player: PlayerState, tile: TileId): TileId | null {
  if (state.ruleset !== "wenzhou") return player.concealed[tile]! >= 1 ? tile : null;
  const { jokerTile, rules } = state.wenzhou;
  const realOnly = rules.noWildcardClaims || !rules.allowWildcardGangUpgrade;
  return spendForIdentity(player.concealed, tile, 1, jokerTile, realOnly)?.[0] ?? null;
}

export function gangActions(state: GameState, player: PlayerState): Action[] {
  const actions: Action[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (concealedGangTiles(state, player, tile)) actions.push({ type: "gang", tile, added: false });
  }
  for (const meld of player.melds) {
    const tile = meld.tiles[0]!;
    if (meld.kind === "peng" && addedGangTile(state, player, tile) !== null) actions.push({ type: "gang", tile, added: true });
  }
  return actions;
}

/* The physical tiles the gang will hold after `action`, including substituted jokers. */
export function gangTiles(state: GameState, seat: Seat, action: Extract<Action, { type: "gang" }>): TileId[] {
  const player = state.players[seat]!;
  if (!action.added) return concealedGangTiles(state, player, action.tile)!;
  const peng = player.melds.find((m) => m.kind === "peng" && m.tiles[0] === action.tile)!;
  return [...peng.tiles, addedGangTile(state, player, action.tile)!];
}

export function applyGang(state: GameState, action: Extract<Action, { type: "gang" }>): GameState {
  const players = clonePlayers(state.players);
  const player = players[state.current]!;
  if (!action.added) {
    const tiles = concealedGangTiles(state, player, action.tile)!;
    for (const t of tiles) player.concealed[t]!--;
    player.melds.push({ kind: "gang", tiles, exposed: false });
    return drawReplacement(state, players);
  }
  const { tile } = action;
  const addedTile = addedGangTile(state, player, tile)!;
  player.concealed[addedTile]!--;
  const robbers = computeRobbers(state, tile);
  if (robbers.length === 0) return completeAddedGang(state, players, state.current, tile, addedTile);
  return {
    ...state,
    players,
    lastDiscard: { seat: state.current, tile },
    openClaims: robbers,
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: { seat: state.current, tile, addedTile },
    phase: "claim",
    drewThisTurn: false,
  };
}
