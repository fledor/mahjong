import {
  Action,
  GameState,
  SEATS,
  Seat,
  applyAction,
  autoAction,
  createGame,
  getLegalActions,
  needsAutoAction,
  nextHandConfig,
  redactGameStateFor,
} from "@mahjong/rules-engine";
import type { ServerMessage } from "@mahjong/protocol";
import { Room, broadcast, isBotSeat } from "./rooms.js";

const DRAW_DELAY_MS = 220;
const BOT_DELAY_MS = 600;

function actingSeat(game: GameState): Seat | null {
  switch (game.phase) {
    case "draw":
    case "discard":
      return game.current;
    case "claim":
      return game.pendingClaim?.seat ?? null;
    case "won":
    case "draw-game":
      return null;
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
  const deadline = room.pendingDeadline;
  const deadlineAt = deadline?.isHumanBank ? deadline.firesAt : null;
  broadcast(
    room,
    (seat): ServerMessage => ({ type: "state", game: redactGameStateFor(game, seat), gameOver, deadlineAt }),
  );
}

function clearPendingDeadline(room: Room): void {
  const deadline = room.pendingDeadline;
  if (!deadline) return;
  clearTimeout(deadline.timer);
  room.pendingDeadline = null;
  if (deadline.isHumanBank) {
    const elapsedMs = Date.now() - deadline.armedAt;
    const incrementMs = (room.config?.timeBankIncrementSeconds ?? 0) * 1000;
    room.timeBankMs[deadline.seat] = Math.max(0, room.timeBankMs[deadline.seat]! - elapsedMs) + incrementMs;
  }
}

export function scheduleNext(room: Room): void {
  clearPendingDeadline(room);
  const game = room.game;
  if (!game) return;
  const seat = actingSeat(game);
  if (seat === null) return;
  const armedAt = Date.now();
  const arm = (delayMs: number, isHumanBank: boolean) => {
    room.pendingDeadline = {
      seat,
      timer: setTimeout(() => runAutoTurn(room), delayMs),
      armedAt,
      firesAt: armedAt + delayMs,
      isHumanBank,
    };
  };

  if (game.phase === "draw") {
    arm(DRAW_DELAY_MS, false);
  } else if (needsAutoAction(game, (s) => isBotSeat(room, s))) {
    arm(BOT_DELAY_MS, false);
  } else if (room.config?.timersEnabled === false) {
  } else if (game.phase === "discard" && !room.hasDiscardedThisHand) {
  } else {
    arm(Math.max(0, room.timeBankMs[seat] ?? 0), true);
  }
}

function runAutoTurn(room: Room): void {
  if (!room.game) return;
  applyValidatedAction(room, autoAction(room.game));
}

export function applyValidatedAction(room: Room, action: Action): void {
  if (!room.game) return;
  room.game = applyAction(room.game, action);
  if (action.type === "discard") room.hasDiscardedThisHand = true;
  scheduleNext(room);
  broadcastState(room);
}

export function isLegalFor(room: Room, seat: Seat, action: Action): boolean {
  if (!room.game) return false;
  if (actingSeat(room.game) !== seat) return false;
  return getLegalActions(room.game).some((legal) => actionsEqual(legal, action));
}

function actionsEqual(a: Action, b: Action): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case "draw":
    case "zimo":
    case "flower-win":
    case "pass":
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
