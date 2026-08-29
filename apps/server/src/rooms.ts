import { randomUUID } from "node:crypto";
import type { WebSocket } from "ws";
import { createGame, GameState, Seat, SEATS } from "@mahjong/rules-engine";
import { jsonReplacer, type MatchConfig } from "@mahjong/protocol";

export interface RoomSeat {
  name: string;
  token: string;
  ws: WebSocket | null;
}

export interface PendingDeadline {
  timer: NodeJS.Timeout;
  armedAt: number;
  firesAt: number;
  kind: "bank" | "override" | "auto";
}

export interface Room {
  code: string;
  seats: (RoomSeat | null)[];
  game: GameState | null;
  config: MatchConfig | null;
  pendingDeadlines: (PendingDeadline | null)[];
  timeBankMs: number[];
  hasDiscardedThisHand: boolean;
}

const rooms = new Map<string, Room>();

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

export function createRoom(hostName: string, hostWs: WebSocket): Room {
  const code = generateRoomCode();
  const seats: (RoomSeat | null)[] = [null, null, null, null];
  seats[0] = { name: hostName, token: generateToken(), ws: hostWs };
  const room: Room = {
    code,
    seats,
    game: null,
    config: null,
    pendingDeadlines: [null, null, null, null],
    timeBankMs: [0, 0, 0, 0],
    hasDiscardedThisHand: false,
  };
  rooms.set(code, room);
  return room;
}

export function getRoom(code: string): Room | undefined {
  return rooms.get(code.toUpperCase());
}

export function joinRoom(room: Room, name: string, ws: WebSocket): { seat: Seat; token: string } | null {
  const seat = SEATS.find((s) => room.seats[s] === null);
  if (seat === undefined) return null;
  const token = generateToken();
  room.seats[seat] = { name, token, ws };
  if (room.config) room.timeBankMs[seat] = room.config.timeBankSeconds * 1000;
  return { seat, token };
}

export function verifySeatToken(room: Room, seat: Seat, token: string): boolean {
  return room.seats[seat]?.token === token;
}

export function startRoomGame(room: Room, config: MatchConfig): void {
  room.config = config;
  room.game = createGame({
    ruleset: config.ruleset,
    minFan: config.minFan,
    useFlowers: config.useFlowers,
    noFlowersBonus: config.noFlowersBonus,
    consecutiveDealerBonus: config.consecutiveDealerBonus,
    wenzhouRules: config.wenzhouRules,
  });
  room.timeBankMs = SEATS.map(() => config.timeBankSeconds * 1000);
  room.hasDiscardedThisHand = false;
}

export function isBotSeat(room: Room, seat: Seat): boolean {
  return room.seats[seat]?.ws == null;
}

export function broadcast(room: Room, build: (seat: Seat) => object): void {
  for (const seat of SEATS) {
    const ws = room.seats[seat]?.ws;
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(build(seat), jsonReplacer));
  }
}
