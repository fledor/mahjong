import type { Action, GameState, Seat } from "@mahjong/rules-engine";
import type { MatchConfig } from "./match-config.js";

export interface LobbySeat {
  name: string;
  connected: boolean;
}

export type ClientMessage =
  | { type: "createRoom"; name: string }
  | { type: "joinRoom"; code: string; name: string }
  | { type: "reconnect"; code: string; seat: Seat; token: string }
  | { type: "startGame"; config: MatchConfig }
  | { type: "action"; action: Action }
  | { type: "nextHand" }
  | { type: "leaveRoom" };

export type ServerMessage =
  | { type: "roomCreated"; code: string; seat: Seat; token: string }
  | { type: "joined"; code: string; seat: Seat; token: string }
  | { type: "reconnected"; seat: Seat }
  | { type: "lobby"; code: string; seats: (LobbySeat | null)[]; hostSeat: Seat; joinOrder: Seat[] }
  | { type: "state"; game: GameState; gameOver: boolean; deadlineAt: number | null }
  | { type: "error"; message: string };
