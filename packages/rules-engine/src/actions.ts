import { applyClaim, claimMelds, currentlyOfferedClaims, discard, pass } from "./claims.js";
import { applyGang, gangActions } from "./gang.js";
import { FLOWER_HAND } from "./hongkong-scoring.js";
import { SEATS, type Action, type GameState, type PlayerState, type Seat } from "./state.js";
import { TILE_TYPE_COUNT, isHonor, type TileId } from "./tiles.js";
import { canReplaceGang, discardFlower, draw, replaceFlower, tilesRemaining } from "./wall.js";
import { finishWin, meetsMinFan, meetsWinRequirement } from "./win.js";

/* Seats with a pending decision. Several seats can decide a claim at once. */
export function actingSeats(state: GameState): Seat[] {
  switch (state.phase) {
    case "maidi":
      if (state.ruleset !== "wenzhou") return [];
      return state.wenzhou.maidiActive === null ? [state.dealer] : state.wenzhou.dingdiPending;
    case "draw":
    case "discard":
    case "flower":
      return [state.current];
    case "claim":
      return currentlyOfferedClaims(state.openClaims).map((c) => c.seat);
    case "won":
    case "draw-game":
      return [];
  }
}

/* Wenzhou's canonical options restrict discarding jokers and suited tiles before honors. */
function legalDiscards(state: GameState, player: PlayerState): TileId[] {
  let held: TileId[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! > 0) held.push(tile);
  }
  if (state.ruleset !== "wenzhou") return held;
  const { jokerTile, rules } = state.wenzhou;
  if (rules.noDiscardingWildcards && held.some((t) => t !== jokerTile)) held = held.filter((t) => t !== jokerTile);
  if (rules.discardPriority && held.some(isHonor)) held = held.filter(isHonor);
  return held;
}

function discardPhaseActions(state: GameState): Action[] {
  const player = state.players[state.current]!;
  const actions: Action[] = legalDiscards(state, player).map((tile) => ({ type: "discard", tile }));
  if (state.drewThisTurn) {
    if (meetsWinRequirement(state, state.current, player, true)) actions.push({ type: "zimo" });
    if (canReplaceGang(state)) actions.push(...gangActions(state, player));
  }
  if (state.ruleset === "hongkong" && player.flowers.length === 7 && meetsMinFan(FLOWER_HAND.fan, state.hongKong.minFan)) {
    actions.push({ type: "flower-win" });
  }
  return actions;
}

export function getLegalActions(state: GameState, seat: Seat): Action[] {
  if (!actingSeats(state).includes(seat)) return [];
  switch (state.phase) {
    case "maidi":
      return state.ruleset === "wenzhou" && state.wenzhou.maidiActive === null
        ? [{ type: "maidi" }, { type: "skip-maidi" }]
        : [{ type: "dingdi" }, { type: "skip-dingdi" }];
    case "flower":
      return tilesRemaining(state) > 0 ? [{ type: "replace-flower" }, { type: "discard-flower" }] : [{ type: "discard-flower" }];
    case "draw":
      return [{ type: "draw" }];
    case "discard":
      return discardPhaseActions(state);
    case "claim": {
      const own = state.openClaims.find((c) => c.seat === seat)!;
      return [...claimMelds(state, own).map((meld): Action => ({ type: "claim", meld })), { type: "pass" }];
    }
    case "won":
    case "draw-game":
      return [];
  }
}

function resolveMaidi(state: GameState, seat: Seat, action: "maidi" | "skip-maidi" | "dingdi" | "skip-dingdi"): GameState {
  if (state.ruleset !== "wenzhou") return state;
  const wenzhou = state.wenzhou;
  switch (action) {
    case "maidi":
      return { ...state, wenzhou: { ...wenzhou, maidiActive: true, dingdiPending: SEATS.filter((s) => s !== state.dealer) } };
    case "skip-maidi":
      return { ...state, phase: "draw", wenzhou: { ...wenzhou, maidiActive: false } };
    case "dingdi":
    case "skip-dingdi": {
      const dingdiPending = wenzhou.dingdiPending.filter((s) => s !== seat);
      const dingdiSeats = action === "dingdi" ? [...wenzhou.dingdiSeats, seat] : wenzhou.dingdiSeats;
      return { ...state, phase: dingdiPending.length === 0 ? "draw" : "maidi", wenzhou: { ...wenzhou, dingdiPending, dingdiSeats } };
    }
  }
}

/* Apply an action already validated with `getLegalActions`. `seat` matters for claims and stake
 * decisions; other actions belong to the current player. */
export function applyAction(state: GameState, seat: Seat, action: Action): GameState {
  switch (action.type) {
    case "replace-flower":
      return replaceFlower(state);
    case "discard-flower":
      return discardFlower(state);
    case "draw":
      return draw(state);
    case "discard":
      return discard(state, action.tile);
    case "zimo":
      return finishWin(state, state.current, "zimo", state.lastDraw, { byGang: state.gangStreak >= 1, byDoubleGang: state.gangStreak >= 2 });
    case "flower-win":
      return finishWin(state, state.current, "zimo", null, { flowerHand: true });
    case "gang":
      return applyGang(state, action);
    case "claim":
      return applyClaim(state, seat, action.meld);
    case "pass":
      return pass(state, seat);
    case "maidi":
    case "skip-maidi":
    case "dingdi":
    case "skip-dingdi":
      return resolveMaidi(state, seat, action.type);
  }
}
