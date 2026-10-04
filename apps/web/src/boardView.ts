import {
  currentHandFan,
  currentZimoWenzhouTier,
  currentlyOfferedClaims,
  gangTiles,
  getLegalActions,
  prospectiveMcrScore,
  type Action,
  type ClaimType,
  type GameState,
  type MeldedSet,
  type PlayerState,
  type Seat,
  type TileId,
} from "@mahjong/rules-engine";
import type { LobbySeat } from "@mahjong/protocol";
import { orderHand } from "./handUtils";
import { seatLabel, turnAnnouncement } from "./seats";

function zimoLabel(game: GameState, seat: Seat, mcrPoints: number | null): string | null {
  if (mcrPoints !== null) return String(mcrPoints);
  if (game.ruleset === "wenzhou") return currentZimoWenzhouTier(game, seat)?.name ?? null;
  const fan = currentHandFan(game, seat, true);
  return fan === null ? null : fan === "limit" ? "LIMIT" : String(fan);
}

/* Another player's melds. MCR keeps concealed gangs entirely face down. */
export function opponentMelds(game: GameState, player: PlayerState): MeldedSet[] {
  return game.ruleset === "mcr" ? player.melds.map((meld) => (meld.exposed ? meld : { ...meld, hidden: true })) : player.melds;
}

/* What the viewer can see and do on the board, shared by every layout. */
export interface BoardView {
  human: PlayerState;
  handTiles: TileId[];
  /* Index of the just-drawn tile, shown apart from the sorted hand, or -1. */
  drawnIndex: number;
  isMyTurn: boolean;
  isMyDiscardTurn: boolean;
  isMyFlowerTurn: boolean;
  /* The viewer has a decision a clock can apply to. */
  hasDecision: boolean;
  legalDiscards: ReadonlySet<TileId> | null;
  flowerActions: Action[];
  canMaidi: boolean;
  canDingdi: boolean;
  canZimo: boolean;
  /* A zimo, flower win, or gang is on offer, so the player may decline it. */
  canPassSelf: boolean;
  /* What a self-draw win would score: fan, MCR points or a Wenzhou tier. */
  zimoLabel: string | null;
  /* MCR qualifying points of a complete hand that cannot yet win. */
  unqualifiedPoints: number | null;
  canFlowerWin: boolean;
  gangActions: Extract<Action, { type: "gang" }>[];
  /* Physical tiles of each gang action, by index. */
  gangMelds: TileId[][];
  claimType: ClaimType | null;
  claimActions: Extract<Action, { type: "claim" }>[];
  passAction: Action | null;
  /* The board shows a choice beyond discarding. */
  hasOptions: boolean;
}

export function boardView(game: GameState, mySeat: Seat, selfOptionsPassed = false): BoardView {
  const human = game.players[mySeat]!;
  const isMyDiscardTurn = game.phase === "discard" && game.current === mySeat;
  const isMyFlowerTurn = game.phase === "flower" && game.current === mySeat;
  const justDrawn = isMyDiscardTurn && game.drewThisTurn ? game.lastDraw : null;
  const { tiles: handTiles, drawnIndex } = orderHand(human.concealed, justDrawn);
  const claim = game.phase === "claim" ? currentlyOfferedClaims(game.openClaims).find((c) => c.seat === mySeat) : undefined;
  const wenzhou = game.ruleset === "wenzhou" ? game.wenzhou : null;
  const isMyMaidiTurn = game.phase === "maidi" && wenzhou?.maidiActive === null && mySeat === game.dealer;
  const isMyDingdiTurn = game.phase === "maidi" && wenzhou?.maidiActive === true && wenzhou.dingdiPending.includes(mySeat);
  const hasDecision = isMyDiscardTurn || isMyFlowerTurn || claim !== undefined || isMyMaidiTurn || isMyDingdiTurn;
  const legal = hasDecision ? getLegalActions(game, mySeat) : [];
  const has = (type: Action["type"]) => legal.some((a) => a.type === type);

  const mcrScore = game.ruleset === "mcr" && isMyDiscardTurn && game.drewThisTurn
    ? prospectiveMcrScore(game, mySeat, human, true, game.lastDraw)
    : null;
  const selfOptions = isMyDiscardTurn && !selfOptionsPassed;
  const canZimo = selfOptions && has("zimo");
  const gangActions = selfOptions ? legal.filter((a) => a.type === "gang") : [];
  const claimActions = claim ? legal.filter((a) => a.type === "claim") : [];
  const view: BoardView = {
    human,
    handTiles,
    drawnIndex,
    isMyTurn: game.current === mySeat && (game.phase === "discard" || game.phase === "draw"),
    isMyDiscardTurn,
    isMyFlowerTurn,
    hasDecision,
    legalDiscards: isMyDiscardTurn ? new Set(legal.flatMap((a) => (a.type === "discard" ? [a.tile] : []))) : null,
    flowerActions: isMyFlowerTurn ? legal : [],
    canMaidi: isMyMaidiTurn && has("maidi"),
    canDingdi: isMyDingdiTurn && has("dingdi"),
    canZimo,
    zimoLabel: !canZimo ? null : zimoLabel(game, mySeat, mcrScore?.qualifyingPoints ?? null),
    unqualifiedPoints: mcrScore && !mcrScore.canWin ? mcrScore.qualifyingPoints : null,
    canFlowerWin: selfOptions && has("flower-win"),
    canPassSelf: canZimo || gangActions.length > 0 || (selfOptions && has("flower-win")),
    gangActions,
    gangMelds: gangActions.map((a) => gangTiles(game, mySeat, a)),
    claimType: claim?.type ?? null,
    claimActions,
    passAction: claim ? legal.find((a) => a.type === "pass") ?? null : null,
    hasOptions: false,
  };
  view.hasOptions = view.unqualifiedPoints !== null || isMyFlowerTurn || view.canZimo || view.canFlowerWin ||
    gangActions.length > 0 || claim !== undefined || view.canMaidi || view.canDingdi;
  return view;
}

export function claimLabel(type: ClaimType, robbing: boolean): string {
  switch (type) {
    case "hu":
      return robbing ? "Rob Gang" : "Win";
    case "peng":
      return "Peng";
    case "gang":
      return "Gang";
    case "chi":
      return "Chi";
  }
}

/* The short status in the centre of the felt. During a claim window it keeps naming the
 * discarder, so it does not reveal which seat can claim. */
export function boardStatus(game: GameState, view: BoardView, mySeat: Seat, lobbySeats?: (LobbySeat | null)[]): string {
  if (game.phase === "won") return "HAND OVER";
  if (game.phase === "draw-game") return "DRAW GAME";
  if (game.phase === "maidi") {
    const deciding = game.ruleset === "wenzhou" && game.wenzhou.maidiActive === null;
    return deciding ? `${seatLabel(game.dealer, game.dealer).toUpperCase()} MAIDI?` : "DINGDI?";
  }
  if (view.claimType) return "CLAIM?";
  if (game.phase === "claim") return turnAnnouncement(game.lastDiscard!.seat, mySeat, lobbySeats);
  if (view.isMyDiscardTurn) return "DISCARD?";
  return turnAnnouncement(game.current, mySeat, lobbySeats);
}
