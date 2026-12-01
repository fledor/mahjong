import { randomUUID } from "node:crypto";
import type { WebSocket } from "ws";
import { createGame, GameState, Seat, SEATS } from "@mahjong/rules-engine";
import { normalizeMatchConfig, jsonReplacer, type MatchConfig } from "@mahjong/protocol";

export interface RoomSeat {
  name: string;
  token: string;
  /* A disconnected owner retains the seat token while a bot takes over. */
  ws: WebSocket | null;
}

/* Each armed timer exposes its expiry to the owning seat unless it is an automatic action. */
export interface PendingDeadline {
  timer: NodeJS.Timeout;
  armedAt: number;
  firesAt: number;
  /* Bank timers debit elapsed time and credit the increment. Override timers use a fixed claim
   * window; automatic timers are hidden from clients. */
  kind: "bank" | "override" | "auto";
}

export interface Room {
  code: string;
  emptySince: number | null;
  seats: (RoomSeat | null)[];
  /* The seat allowed to start the game; see `reassignHost`. */
  hostSeat: Seat;
  /* Occupied seats in join order, for the lobby list. A leave removes a seat; a disconnect does
   * not. */
  joinOrder: Seat[];
  game: GameState | null;
  /* Match settings persist across hands; the engine state describes the current hand. */
  config: MatchConfig | null;
  /* Indexed by seat because multiple claim decisions can have deadlines at once. */
  pendingDeadlines: (PendingDeadline | null)[];
  /* Remaining decision time in milliseconds, reset at the start of each hand. */
  timeBankMs: number[];
  /* Each seat's opening discard is untimed, including after a claim or gang. */
  hasDiscardedThisHand: boolean[];
  /* Seats that asked for the next hand; it starts once every connected player has. */
  nextHandReady: Seat[];
}

export const ROOM_TTL_MS = 30 * 60 * 1000;
const MAX_ROOMS = 1000;

const rooms = new Map<string, Room>();

// Numeric room codes are easy to read aloud and enter on phones.
const CODE_ALPHABET = "0123456789";
const CODE_LENGTH = 5;

function generateRoomCode(): string {
  let code: string;
  do {
    code = Array.from(
      { length: CODE_LENGTH },
      () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)],
    ).join("");
  } while (rooms.has(code));
  return code;
}

export function generateToken(): string {
  return randomUUID();
}

/* Seats are random so turn order does not follow who created or joined first. */
export function createRoom(hostName: string, hostWs: WebSocket): { room: Room; seat: Seat } {
  if (rooms.size >= MAX_ROOMS) throw new Error("Room limit reached. Try again later.");
  const code = generateRoomCode();
  const seats: (RoomSeat | null)[] = [null, null, null, null];
  const seat = SEATS[Math.floor(Math.random() * SEATS.length)]!;
  seats[seat] = { name: hostName, token: generateToken(), ws: hostWs };
  const room: Room = {
    code,
    emptySince: null,
    seats,
    hostSeat: seat,
    joinOrder: [seat],
    game: null,
    config: null,
    pendingDeadlines: [null, null, null, null],
    timeBankMs: [0, 0, 0, 0],
    hasDiscardedThisHand: [false, false, false, false],
    nextHandReady: [],
  };
  rooms.set(code, room);
  return { room, seat };
}

export function getRoom(code: string): Room | undefined {
  return rooms.get(code);
}

/* A mid-game join gets a full time bank rather than inheriting the previous occupant's balance. */
export function joinRoom(room: Room, name: string, ws: WebSocket): { seat: Seat; token: string } | null {
  const empty = SEATS.filter((s) => room.seats[s] === null);
  if (empty.length === 0) return null;
  const seat = empty[Math.floor(Math.random() * empty.length)]!;
  const token = generateToken();
  room.seats[seat] = { name, token, ws };
  room.joinOrder.push(seat);
  if (room.config) room.timeBankMs[seat] = room.config.timeBankSeconds * 1000;
  return { seat, token };
}

/* Hosting moves to the earliest connected joiner. A vacated host seat falls back to the earliest
 * remaining joiner; a disconnected host keeps hosting while nobody else is connected. */
export function reassignHost(room: Room): void {
  const others = room.joinOrder.filter((s) => s !== room.hostSeat);
  const next = others.find((s) => room.seats[s]?.ws) ?? (room.seats[room.hostSeat] === null ? others[0] : undefined);
  if (next !== undefined) room.hostSeat = next;
}

/* A leave frees the seat for a new player. */
export function leaveRoom(room: Room, seat: Seat): void {
  room.seats[seat] = null;
  room.joinOrder = room.joinOrder.filter((s) => s !== seat);
  room.nextHandReady = room.nextHandReady.filter((s) => s !== seat);
  if (seat === room.hostSeat) reassignHost(room);
  updateRoomPresence(room);
}

export function verifySeatToken(room: Room, seat: Seat, token: string): boolean {
  return room.seats[seat]?.token === token;
}

export function startRoomGame(room: Room, config: MatchConfig): void {
  config = normalizeMatchConfig(config);
  room.config = config;
  room.game = createGame({
    ruleset: config.ruleset,
    minFan: config.minFan,
    useFlowers: config.useFlowers,
    noFlowersBonus: config.noFlowersBonus,
    halfSpicy: config.halfSpicy,
    consecutiveDealerBonus: config.consecutiveDealerBonus,
    fanCap: config.fanCap,
    wenzhouRules: config.wenzhouRules,
    classicalLimit: config.classicalLimit,
  });
  room.timeBankMs = SEATS.map(() => config.timeBankSeconds * 1000);
  room.hasDiscardedThisHand = SEATS.map(() => false);
  room.nextHandReady = [];
}

/* Disconnected and unclaimed seats are bot-controlled. */
export function isBotSeat(room: Room, seat: Seat): boolean {
  return room.seats[seat]?.ws == null;
}

export function broadcast(room: Room, build: (seat: Seat) => object): void {
  for (const seat of SEATS) {
    const ws = room.seats[seat]?.ws;
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(build(seat), jsonReplacer));
  }
}

export function updateRoomPresence(room: Room, now = Date.now()): void {
  if (room.seats.some(s => s?.ws)) room.emptySince = null;
  else room.emptySince ??= now;
}

export function cleanupRooms(now = Date.now()): void {
  for (const room of rooms.values()) {
    if (room.emptySince !== null && now - room.emptySince >= ROOM_TTL_MS) {
      for (const deadline of room.pendingDeadlines) if (deadline) clearTimeout(deadline.timer);
      room.pendingDeadlines.fill(null);
      rooms.delete(room.code);
    }
  }
}

export function disposeRooms(): void {
  for (const room of rooms.values()) {
    for (const deadline of room.pendingDeadlines) if (deadline) clearTimeout(deadline.timer);
  }
  rooms.clear();
}
