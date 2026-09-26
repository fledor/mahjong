import { TILE_TYPE_COUNT, TileId } from "./tiles.js";
import { GameState, PlayerState, Seat } from "./game.js";

export function redactGameStateFor(state: GameState, viewer: Seat): GameState {
  const revealAll = state.phase === "draw-game";
  const revealWinner = state.phase === "won" && state.winner !== null ? state.winner : null;
  return {
    ...state,
    wall: state.wall.map(() => 0 as TileId),
    players: state.players.map((player, seat) =>
      seat === viewer || revealAll || seat === revealWinner ? player : redactedPlayer(player),
    ),
    lastDraw: state.current === viewer ? state.lastDraw : null,
    openClaims: state.openClaims.filter((c) => c.seat === viewer),
    provisionalClaim: state.provisionalClaim?.seat === viewer ? state.provisionalClaim : null,
    provisionalMeld: state.provisionalClaim?.seat === viewer ? state.provisionalMeld : null,
  };
}

function redactedPlayer(player: PlayerState): PlayerState {
  return { ...player, concealed: redactedConcealed(player.concealed),
    melds: player.melds.map(meld => meld.exposed ? meld : { ...meld, hidden: true, tiles: meld.tiles.map(() => 0) }),
  };
}

function redactedConcealed(concealed: Uint8Array): Uint8Array {
  let total = 0;
  for (let i = 0; i < concealed.length; i++) total += concealed[i]!;
  const fake = new Uint8Array(TILE_TYPE_COUNT);
  if (total > 0) fake[0] = total;
  return fake;
}
