import {
  Action,
  GameState,
  SEATS,
  Seat,
  actingSeats,
  applyAction,
  autoAction,
  createGame,
  getLegalActions,
  nextHandConfig,
  redactGameStateFor,
  timeoutAction,
} from "@mahjong/rules-engine";
import {
  BOT_DELAY_MS,
  DRAW_DELAY_MS,
  OVERRIDE_DELAY_MS,
  matchIsOver,
  type ServerMessage,
} from "@mahjong/protocol";
import { Room, broadcast, isBotSeat, reassignHost } from "./rooms.js";

export function roomMatchIsOver(room: Room): boolean {
  if (!room.game || !room.config) return false;
  return matchIsOver(room.game, room.config.gameLengthRounds);
}

function connectedSeats(room: Room): Seat[] {
  return SEATS.filter((seat) => !isBotSeat(room, seat));
}

function handAwaitingNext(room: Room): boolean {
  return room.game !== null && (room.game.phase === "won" || room.game.phase === "draw-game") && !roomMatchIsOver(room);
}

export function broadcastState(room: Room): void {
  if (!room.game) return;
  const gameOver = roomMatchIsOver(room);
  const game = room.game;
  const connected = connectedSeats(room);
  const nextHand = handAwaitingNext(room)
    ? { ready: connected.filter((s) => room.nextHandReady.includes(s)), waiting: connected.filter((s) => !room.nextHandReady.includes(s)) }
    : null;
  broadcast(room, (seat): ServerMessage => {
    const deadline = room.pendingDeadlines[seat];
    const deadlineAt = deadline && deadline.kind !== "auto" ? deadline.firesAt : null;
    return { type: "state", game: redactGameStateFor(game, seat), gameOver, deadlineAt, nextHand };
  });
}

/* Membership changes debit elapsed time but only a completed decision earns the increment. */
function clearPendingDeadline(room: Room, seat: Seat, completed: boolean): void {
  const deadline = room.pendingDeadlines[seat];
  if (!deadline) return;
  clearTimeout(deadline.timer);
  room.pendingDeadlines[seat] = null;
  if (deadline.kind === "bank") {
    const elapsedMs = Date.now() - deadline.armedAt;
    const incrementMs = completed ? (room.config?.timeBankIncrementSeconds ?? 0) * 1000 : 0;
    const capMs = (room.config?.timeBankSeconds ?? 0) * 2000;
    room.timeBankMs[seat] = Math.min(capMs, Math.max(0, room.timeBankMs[seat]! - elapsedMs) + incrementMs);
  }
}

function clearAllPendingDeadlines(room: Room, completedSeat?: Seat): void {
  for (const seat of SEATS) clearPendingDeadline(room, seat, seat === completedSeat);
}

/* Rearm current decisions after every state change so broadcasts see their new deadlines. */
export function scheduleNext(room: Room, completedSeat?: Seat): void {
  const previous = [...room.pendingDeadlines];
  clearAllPendingDeadlines(room, completedSeat);
  const game = room.game;
  if (!game) return;
  const seats = actingSeats(game);
  if (seats.length === 0) return;
  const armedAt = Date.now();
  // All remaining decisions use the provisional window, including claims tied at the same priority.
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
      // Unlimited human decisions leave bot and draw automation active.
    } else if (game.phase === "discard" && !room.hasDiscardedThisHand[seat]) {
      // Each player can take unlimited time before their first discard.
    } else if (overrideWindow) {
      const old = previous[seat];
      arm(seat, old?.kind === "override" ? Math.max(0, old.firesAt - armedAt) : OVERRIDE_DELAY_MS, "override");
    } else {
      arm(seat, Math.max(0, room.timeBankMs[seat] ?? 0), "bank");
    }
  }
}

/* Recheck the acting seat against current state. Keep the deadline until applyValidatedAction
 * settles its bank accounting. */
function runAutoTurn(room: Room, seat: Seat): void {
  if (!room.game) return;
  if (!actingSeats(room.game).includes(seat)) return;
  const game = room.game;
  try {
    const action = isBotSeat(room, seat) || game.phase === "draw" ? autoAction(game, seat, { level: room.config?.botLevel }) : timeoutAction(game, seat);
    applyValidatedAction(room, seat, action);
  } catch (error) {
    // Timer callbacks run outside the message handler, so an engine error here would otherwise
    // stop the process and lose every room. Fall back to another legal action to keep the hand going.
    console.error(`Automatic turn failed in room ${room.code} for seat ${seat}`, error);
    // The action was applied and a later step failed; applying another would act twice.
    if (room.game !== game) return;
    for (const fallback of getLegalActions(game, seat)) {
      try {
        applyValidatedAction(room, seat, fallback);
        return;
      } catch (fallbackError) {
        console.error(`Fallback action ${fallback.type} failed in room ${room.code}`, fallbackError);
        if (room.game !== game) return;
      }
    }
  }
}

/* The only path into `applyAction`, for players, bots and timeouts alike. */
export function applyValidatedAction(room: Room, seat: Seat, action: Action): void {
  if (!room.game) return;
  room.game = applyAction(room.game, seat, action);
  if (action.type === "discard") room.hasDiscardedThisHand[seat] = true;
  // Schedule first so the broadcast carries the new deadlines.
  scheduleNext(room, seat);
  broadcastState(room);
}

/* Validate network actions against the engine's legal choices before applying them. */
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
    case "replace-flower":
    case "discard-flower":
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

/* Record a seat's request for the next hand and start it once every connected player agrees. */
export function requestNextHand(room: Room, seat: Seat): void {
  if (!handAwaitingNext(room)) return;
  if (!room.nextHandReady.includes(seat)) room.nextHandReady.push(seat);
  advanceWhenReady(room);
}

/* Bots and disconnected seats never hold up the next hand, but a table without a connected player
 * does not advance on its own. */
export function advanceWhenReady(room: Room): void {
  if (!handAwaitingNext(room)) return;
  const connected = connectedSeats(room);
  if (connected.length > 0 && connected.every((s) => room.nextHandReady.includes(s))) advanceToNextHand(room);
  else broadcastState(room);
}

function advanceToNextHand(room: Room): void {
  room.game = createGame(nextHandConfig(room.game!));
  room.nextHandReady = [];
  // Reset clocks each hand, including when the dealer retains the deal.
  if (room.config) room.timeBankMs = SEATS.map(() => room.config!.timeBankSeconds * 1000);
  room.hasDiscardedThisHand = SEATS.map(() => false);
  scheduleNext(room);
  broadcastState(room);
}

/* Ends a finished match and keeps the seats, tokens and settings for a rematch. */
export function returnToLobby(room: Room): boolean {
  if (!roomMatchIsOver(room)) return false;
  clearAllPendingDeadlines(room);
  room.game = null;
  room.nextHandReady = [];
  room.hasDiscardedThisHand = SEATS.map(() => false);
  if (!room.seats[room.hostSeat]?.ws) reassignHost(room);
  return true;
}
