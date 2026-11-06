import { WebSocket, WebSocketServer } from "ws";
import { jsonReplacer, normalizeMatchConfig, type ClientMessage, type ServerMessage } from "@mahjong/protocol";
import type { Seat } from "@mahjong/rules-engine";
import {
  Room,
  broadcast,
  createRoom,
  getRoom,
  joinRoom,
  leaveRoom,
  reassignHost,
  startRoomGame,
  verifySeatToken,
  updateRoomPresence,
  cleanupRooms,
  disposeRooms,
} from "./rooms.js";
import {
  advanceWhenReady,
  applyValidatedAction,
  broadcastState,
  isLegalFor,
  requestNextHand,
  returnToLobby,
  scheduleNext,
} from "./game-loop.js";

import { isClientMessage } from "./validation.js";

/* A connection gains a room and seat by creating, joining or reconnecting. */
interface Connection {
  ws: WebSocket;
  room: Room | null;
  seat: Seat | null;
}

function send(ws: WebSocket, message: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message, jsonReplacer));
}

function broadcastLobby(room: Room): void {
  broadcast(
    room,
    (): ServerMessage => ({
      type: "lobby",
      code: room.code,
      seats: room.seats.map((s) => (s ? { name: s.name, connected: s.ws !== null } : null)),
      hostSeat: room.hostSeat,
      joinOrder: room.joinOrder,
      config: room.config,
      inGame: room.game !== null,
    }),
  );
}

function handleMessage(conn: Connection, message: ClientMessage): void {
  const association = message.type === "createRoom" || message.type === "joinRoom" || message.type === "reconnect";
  if (association && conn.room) return send(conn.ws, { type: "error", message: "Leave your current room first." });
  if (!association && (!conn.room || conn.seat === null || conn.room.seats[conn.seat]?.ws !== conn.ws)) {
    return send(conn.ws, { type: "error", message: "This connection no longer owns a seat." });
  }
  switch (message.type) {
    case "createRoom": {
      const { room, seat } = createRoom(message.name, conn.ws);
      conn.room = room;
      conn.seat = seat;
      send(conn.ws, { type: "roomCreated", code: room.code, seat, token: room.seats[seat]!.token });
      broadcastLobby(room);
      return;
    }

    case "joinRoom": {
      const room = getRoom(message.code);
      if (!room) return send(conn.ws, { type: "error", message: "room not found" });
      // Mid-game joins replace only unclaimed bot seats; disconnected owners retain their seats
      // and tokens.
      const result = joinRoom(room, message.name, conn.ws);
      if (!result) return send(conn.ws, { type: "error", message: "room is full" });
      conn.room = room;
      conn.seat = result.seat;
      updateRoomPresence(room);
      send(conn.ws, { type: "joined", code: room.code, seat: result.seat, token: result.token });
      broadcastLobby(room);
      if (room.game) {
        // The seat is no longer a bot: rearm with a human deadline, then send the current hand.
        scheduleNext(room);
        broadcastState(room);
      }
      return;
    }

    case "reconnect": {
      const room = getRoom(message.code);
      if (!room || !verifySeatToken(room, message.seat, message.token)) {
        return send(conn.ws, { type: "error", message: "invalid room or token" });
      }
      const previous = room.seats[message.seat]!.ws;
      room.seats[message.seat]!.ws = conn.ws;
      updateRoomPresence(room);
      previous?.close(4001, "Seat reconnected elsewhere");
      conn.room = room;
      conn.seat = message.seat;
      send(conn.ws, { type: "reconnected", seat: message.seat });
      broadcastLobby(room);
      if (room.game) {
        scheduleNext(room);
        broadcastState(room);
      }
      return;
    }

    case "startGame": {
      if (!conn.room || conn.seat !== conn.room.hostSeat) {
        return send(conn.ws, { type: "error", message: "only the host can start the game" });
      }
      if (conn.room.game) return;
      startRoomGame(conn.room, message.config);
      scheduleNext(conn.room);
      broadcastState(conn.room);
      broadcastLobby(conn.room);
      return;
    }

    case "updateConfig": {
      if (!conn.room || conn.seat !== conn.room.hostSeat || conn.room.game) return;
      conn.room.config = normalizeMatchConfig(message.config);
      broadcastLobby(conn.room);
      return;
    }

    case "returnToLobby": {
      if (!conn.room || !returnToLobby(conn.room)) return;
      broadcastLobby(conn.room);
      return;
    }

    case "action": {
      if (!conn.room || conn.seat === null) return;
      if (!isLegalFor(conn.room, conn.seat, message.action)) {
        return send(conn.ws, { type: "error", message: "illegal action" });
      }
      applyValidatedAction(conn.room, conn.seat, message.action);
      return;
    }

    case "nextHand": {
      if (!conn.room || conn.seat === null) return;
      requestNextHand(conn.room, conn.seat);
      return;
    }

    case "leaveRoom": {
      if (!conn.room || conn.seat === null) return;
      const room = conn.room;
      leaveRoom(room, conn.seat);
      conn.room = null;
      conn.seat = null;
      broadcastLobby(room);
      scheduleNext(room);
      advanceWhenReady(room);
      return;
    }
  }
}

export function createServer(port = 8080) {
  const wss = new WebSocketServer({ port, maxPayload: 8192 });
  let stopped = false;
  const cleanup = setInterval(cleanupRooms, 60_000);
  cleanup.unref();
  wss.on("close", () => { stopped = true; clearInterval(cleanup); disposeRooms(); });

  wss.on("connection", (ws) => {
    const conn: Connection = { ws, room: null, seat: null };

    let windowStart = Date.now();
    let messages = 0;
    let alive = true;
    ws.on("pong", () => { alive = true; });
    const heartbeat = setInterval(() => {
      if (!alive) { ws.terminate(); return; }
      alive = false;
      ws.ping();
    }, 30_000);
    heartbeat.unref();
    ws.on("error", () => ws.terminate());
    ws.on("message", (raw) => {
      if (Date.now() - windowStart >= 10_000) { windowStart = Date.now(); messages = 0; }
      if (++messages > 100) { ws.close(1008, "Too many messages"); return; }
      let message: unknown;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        send(ws, { type: "error", message: "malformed message" });
        return;
      }
      if (!isClientMessage(message)) return send(ws, { type: "error", message: "invalid message" });
      try {
        handleMessage(conn, message);
      } catch (error) {
        console.error("Failed to handle client message", error);
        send(ws, { type: "error", message: "Unable to complete request. Try again later." });
      }
    });

    ws.on("close", () => {
      clearInterval(heartbeat);
      if (stopped) return;
      if (!conn.room || conn.seat === null) return;
      const seatState = conn.room.seats[conn.seat];
      if (seatState?.ws !== ws) return;
      seatState.ws = null;
      try {
        updateRoomPresence(conn.room);
        if (!conn.room.game && conn.seat === conn.room.hostSeat) reassignHost(conn.room);
        broadcastLobby(conn.room);
        // The seat is now a bot and needs a bot deadline.
        scheduleNext(conn.room);
        advanceWhenReady(conn.room);
      } catch (error) {
        console.error(`Failed to handle a disconnect in room ${conn.room.code}`, error);
      }
    });
  });

  return wss;
}
