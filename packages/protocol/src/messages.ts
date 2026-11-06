import type { Action, GameState, Seat } from "@mahjong/rules-engine";
import type { MatchConfig } from "./match-config.js";

/* A lobby seat. Reconnect tokens never leave their own client. */
export interface LobbySeat {
  name: string;
  connected: boolean;
}

/* Connected players who have and have not asked for the next hand, once a hand has ended. */
export interface NextHandReadiness {
  ready: Seat[];
  waiting: Seat[];
}

export type ClientMessage =
  | { type: "createRoom"; name: string }
  | { type: "joinRoom"; code: string; name: string }
  | { type: "reconnect"; code: string; seat: Seat; token: string }
  | { type: "startGame"; config: MatchConfig }
  | { type: "action"; action: Action }
  | { type: "nextHand" }
  /* The host's lobby settings, so other players see them before the game starts. */
  | { type: "updateConfig"; config: MatchConfig }
  /* After the match ends, returns the whole room to its lobby for a rematch. */
  | { type: "returnToLobby" }
  /* Unlike a dropped connection, leaving frees the seat and invalidates its token. */
  | { type: "leaveRoom" };

export type ServerMessage =
  | { type: "roomCreated"; code: string; seat: Seat; token: string }
  | { type: "joined"; code: string; seat: Seat; token: string }
  | { type: "reconnected"; seat: Seat }
  /* Sent on membership changes. `joinOrder` lists occupied seats by join time for display; seat
   * numbers are random. `config` is null until the host shares settings; `inGame` is false while
   * the room waits in its lobby. */
  | {
      type: "lobby";
      code: string;
      seats: (LobbySeat | null)[];
      hostSeat: Seat;
      joinOrder: Seat[];
      config: MatchConfig | null;
      inGame: boolean;
    }
  /* Sent after every action, redacted per recipient. `deadlineAt` is only the recipient's own
   * decision deadline, so no client learns who else is deciding. */
  | { type: "state"; game: GameState; gameOver: boolean; deadlineAt: number | null; nextHand: NextHandReadiness | null }
  | { type: "error"; message: string };
