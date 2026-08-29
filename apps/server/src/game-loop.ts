import {
  Action,
  GameState,
  SEATS,
  Seat,
  applyAction,
  autoAction,
  createGame,
  currentlyOfferedClaims,
  getLegalActions,
  nextHandConfig,
  redactGameStateFor,
} from "@mahjong/rules-engine";
import type { ServerMessage } from "@mahjong/protocol";
import { Room, broadcast, isBotSeat } from "./rooms.js";

const DRAW_DELAY_MS = 220;
const BOT_DELAY_MS = 600;
const OVERRIDE_DELAY_MS = 1400;

function actingSeats(game: GameState): Seat[] {
  switch (game.phase) {
    case "maidi":
      return game.maidiActive === null ? [game.dealer] : game.dingdiPending;
    case "draw":
    case "discard":
      return [game.current];
    case "claim":
      return currentlyOfferedClaims(game.openClaims).map((c) => c.seat);
    case "won":
    case "draw-game":
      return [];
  }
}

function matchIsOver(room: Room): boolean {
  const game = room.game;
  if (!game || !room.config) return false;
  return (
    room.config.gameLengthRounds > 0 &&
    (game.phase === "won" || game.phase === "draw-game") &&
    game.roundsCompleted >= room.config.gameLengthRounds
  );
}

export function broadcastState(room: Room): void {
  if (!room.game) return;
  const gameOver = matchIsOver(room);
  const game = room.game;
  broadcast(room, (seat): ServerMessage => {
    const deadline = room.pendingDeadlines[seat];
    const deadlineAt = deadline && deadline.kind !== "auto" ? deadline.firesAt : null;
    return { type: "state", game: redactGameStateFor(game, seat), gameOver, deadlineAt };
  });
}

function clearPendingDeadline(room: Room, seat: Seat): void {
  const deadline = room.pendingDeadlines[seat];
  if (!deadline) return;
  clearTimeout(deadline.timer);
  room.pendingDeadlines[seat] = null;
  if (deadline.kind === "bank") {
    const elapsedMs = Date.now() - deadline.armedAt;
    const incrementMs = (room.config?.timeBankIncrementSeconds ?? 0) * 1000;
    room.timeBankMs[seat] = Math.max(0, room.timeBankMs[seat]! - elapsedMs) + incrementMs;
  }
}

function clearAllPendingDeadlines(room: Room): void {
  for (const seat of SEATS) clearPendingDeadline(room, seat);
}

export function scheduleNext(room: Room): void {
  clearAllPendingDeadlines(room);
  const game = room.game;
  if (!game) return;
  const seats = actingSeats(game);
  if (seats.length === 0) return;
  const armedAt = Date.now();
  const overrideWindow = game.phase === "claim" && game.provisionalClaim !== null;

  const arm = (seat: Seat, delayMs: number, kind: "bank" | "override" | "auto") => {
    room.pendingDeadlines[seat] = {
      timer: setTimeout(() => runAutoTurn(room, seat), delayMs),
      armedAt,
      firesAt: armedAt + delayMs,
      kind,
    };
  };

  for (const seat of seats) {
    if (game.phase === "draw") {
      arm(seat, DRAW_DELAY_MS, "auto");
    } else if (isBotSeat(room, seat)) {
      arm(seat, overrideWindow ? OVERRIDE_DELAY_MS : BOT_DELAY_MS, "auto");
    } else if (room.config?.timersEnabled === false) {
    } else if (game.phase === "discard" && !room.hasDiscardedThisHand) {
    } else if (overrideWindow) {
      arm(seat, OVERRIDE_DELAY_MS, "override");
    } else {
      arm(seat, Math.max(0, room.timeBankMs[seat] ?? 0), "bank");
    }
  }
}

function runAutoTurn(room: Room, seat: Seat): void {
  if (!room.game) return;
  if (!actingSeats(room.game).includes(seat)) return;
  applyValidatedAction(room, seat, autoAction(room.game, seat));
}

export function applyValidatedAction(room: Room, seat: Seat, action: Action): void {
  if (!room.game) return;
  room.game = applyAction(room.game, seat, action);
  if (action.type === "discard") room.hasDiscardedThisHand = true;
  scheduleNext(room);
  broadcastState(room);
}

export function isLegalFor(room: Room, seat: Seat, action: Action): boolean {
  if (!room.game) return false;
  if (!actingSeats(room.game).includes(seat)) return false;
  return getLegalActions(room.game, seat).some((legal) => actionsEqual(legal, action));
}

function actionsEqual(a: Action, b: Action): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case "draw":
    case "zimo":
    case "flower-win":
    case "pass":
    case "maidi":
    case "skip-maidi":
    case "dingdi":
    case "skip-dingdi":
      return true;
    case "discard":
      return b.type === "discard" && a.tile === b.tile;
    case "gang":
      return b.type === "gang" && a.tile === b.tile && a.added === b.added;
    case "claim":
      return (
        b.type === "claim" &&
        a.meld.length === b.meld.length &&
        a.meld.every((tile, i) => tile === b.meld[i])
      );
  }
}

export function advanceToNextHand(room: Room): void {
  if (!room.game || matchIsOver(room)) return;
  room.game = createGame(nextHandConfig(room.game));
  if (room.config) room.timeBankMs = SEATS.map(() => room.config!.timeBankSeconds * 1000);
  room.hasDiscardedThisHand = false;
  scheduleNext(room);
  broadcastState(room);
}
