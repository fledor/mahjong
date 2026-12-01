import {
  CLASSICAL_DEAD_WALL_SIZE,
  WENZHOU_DEAD_WALL_SIZE,
  clonePlayers,
  nextSeat,
  type GameState,
  type PlayerState,
} from "./state.js";
import { isFlower, type TileId } from "./tiles.js";
import { finishWin } from "./win.js";

/* Tail tiles no normal or flower draw may take: Wenzhou's dead wall or joker indicator, or the
 * classical dead wall, which only gang replacements use. */
function reservedTailTiles(state: GameState): number {
  if (state.ruleset === "classical") return CLASSICAL_DEAD_WALL_SIZE;
  if (state.ruleset !== "wenzhou") return 0;
  return state.wenzhou.rules.deadWall ? WENZHOU_DEAD_WALL_SIZE : 1;
}

/* Tiles left for normal and replacement draws combined; in classical, the live wall. */
export function tilesRemaining(state: GameState): number {
  return state.wall.length - reservedTailTiles(state) - state.wallIndex - state.replacementDraws;
}

/* A gang needs a replacement tile, and no gang is declared once the live wall is empty. */
export function canReplaceGang(state: GameState): boolean {
  if (tilesRemaining(state) <= 0) return false;
  return state.ruleset !== "classical" || state.classical.deadWallDraws < CLASSICAL_DEAD_WALL_SIZE;
}

function takeDeadWallTile(state: GameState): { state: GameState; tile: TileId } | null {
  if (state.ruleset !== "classical" || state.classical.deadWallDraws >= CLASSICAL_DEAD_WALL_SIZE) return null;
  const tile = state.wall[state.wall.length - 1 - state.classical.deadWallDraws]!;
  return { state: { ...state, classical: { ...state.classical, deadWallDraws: state.classical.deadWallDraws + 1 } }, tile };
}

function takeReplacement(state: GameState): { state: GameState; tile: TileId } | null {
  if (tilesRemaining(state) <= 0) return null;
  const tile = state.wall[state.wall.length - 1 - reservedTailTiles(state) - state.replacementDraws]!;
  return { state: { ...state, replacementDraws: state.replacementDraws + 1 }, tile };
}

/* Set a Hong Kong flower aside; all eight win immediately. */
function revealFlower(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  players[state.current]!.flowers.push(tile);
  if (state.ruleset === "hongkong" && players[state.current]!.flowers.length >= 8) {
    return finishWin({ ...state, players }, state.current, "zimo", null, { eightImmortals: true });
  }
  return { ...state, players };
}

/* Give the current player a drawn tile. MCR pauses on a flower for the player's choice; Hong Kong
 * sets flowers aside and draws replacements. Players must already be cloned. */
function receive(state: GameState, drawn: TileId, provenance: "normal" | "gang" | "flower"): GameState {
  let s = state;
  let tile = drawn;
  let replacedFlower = false;
  while (isFlower(tile)) {
    replacedFlower = true;
    if (s.ruleset === "mcr") {
      return { ...s, phase: "flower", pendingFlower: tile, lastDraw: tile, drawProvenance: "flower", wallExhausted: tilesRemaining(s) <= 0, drewThisTurn: false };
    }
    s = revealFlower(s, tile);
    if (s.phase === "won") return s;
    const replacement = takeReplacement(s);
    if (!replacement) return { ...s, phase: "draw-game" };
    s = replacement.state;
    tile = replacement.tile;
  }
  s.players[s.current]!.concealed[tile]!++;
  const gangStreak = provenance === "gang" ? s.gangStreak + 1 : 0;
  if (s.ruleset === "wenzhou" && s.wenzhou.rules.threeWildcardAutowin && s.players[s.current]!.concealed[s.wenzhou.jokerTile]! >= 3) {
    return finishWin(s, s.current, "zimo", tile, { byGang: gangStreak >= 1, byDoubleGang: gangStreak >= 2 });
  }
  return {
    ...s,
    lastDraw: tile,
    // The last drawable tile, including a replacement, qualifies for last-tile wins.
    wallExhausted: tilesRemaining(s) <= 0,
    gangStreak,
    // A classical flower replacement comes from the live wall, so the tile is no longer a dead-wall
    // tile, though the gang still counts toward the streak.
    drawProvenance: s.ruleset === "classical" && replacedFlower && provenance === "gang" ? "flower" : provenance,
    phase: "discard",
    drewThisTurn: true,
  };
}

export function draw(state: GameState): GameState {
  if (tilesRemaining(state) <= 0) return { ...state, phase: "draw-game" };
  const s: GameState = { ...state, players: clonePlayers(state.players), wallIndex: state.wallIndex + 1 };
  return receive(s, state.wall[state.wallIndex]!, "normal");
}

/* Draw a gang's replacement from the tail, in classical from the dead wall. */
export function drawReplacement(state: GameState, players: PlayerState[]): GameState {
  const replacement = state.ruleset === "classical" ? takeDeadWallTile({ ...state, players }) : takeReplacement({ ...state, players });
  if (!replacement) return { ...state, players, phase: "draw-game" };
  return receive(replacement.state, replacement.tile, "gang");
}

export function replaceFlower(state: GameState): GameState {
  if (state.pendingFlower === null) return state;
  const players = clonePlayers(state.players);
  players[state.current]!.flowers.push(state.pendingFlower);
  const replacement = takeReplacement({ ...state, players, pendingFlower: null });
  if (!replacement) return { ...state, players, pendingFlower: null, phase: "draw-game" };
  return receive(replacement.state, replacement.tile, "flower");
}

export function discardFlower(state: GameState): GameState {
  if (state.pendingFlower === null) return state;
  const players = clonePlayers(state.players);
  players[state.current]!.discards.push(state.pendingFlower);
  return {
    ...state,
    players,
    pendingFlower: null,
    lastDiscard: { seat: state.current, tile: state.pendingFlower },
    current: nextSeat(state.current),
    phase: "draw",
    discards: state.discards + 1,
    gangStreak: 0,
    drawProvenance: null,
    drewThisTurn: false,
    openClaims: [],
  };
}
