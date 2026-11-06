import { useCallback, useEffect, useRef, useState } from "react";
import {
  createGame,
  type Action,
  type GameState,
  type Seat,
  clampBotLevel,
} from "@mahjong/rules-engine";
import {
  DEFAULT_MATCH_CONFIG,
  defaultMatchConfig,
  reviveGameState,
  type ClientMessage,
  type LobbySeat,
  type MatchConfig,
  type NextHandReadiness,
  type ServerMessage,
} from "@mahjong/protocol";

// Use the page's hostname so LAN clients can reach the development server.
const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? `ws://${window.location.hostname}:8080`;

interface StoredSession {
  code: string;
  seat: Seat;
  token: string;
}

const SESSION_KEY = "mahjong-mp-session";

// Keep room tokens scoped to a tab so reconnecting cannot take over another tab's seat.
function loadStoredSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

/* App uses this presence check to select its initial screen without exposing the token. */
export function hasStoredOnlineSession(): boolean {
  return loadStoredSession() !== null;
}

/* Match the solo hook's board interface. A placeholder game keeps unconditional board hooks safe
 * until the first server state arrives. */
export function useMultiplayerGame() {
  const [config, setConfig] = useState<MatchConfig>(DEFAULT_MATCH_CONFIG);
  const [game, setGame] = useState<GameState>(() => createGame({}));
  const [gameOver, setGameOver] = useState(false);
  const [started, setStarted] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [mySeat, setMySeat] = useState<Seat | null>(null);
  const [lobbySeats, setLobbySeats] = useState<(LobbySeat | null)[]>([null, null, null, null]);
  // The seat authorized to start the game — randomized at room creation, independent of seat 0.
  const [hostSeat, setHostSeat] = useState<Seat>(0);
  // Occupied seats in join order, for display. Seats themselves are assigned at random.
  const [joinOrder, setJoinOrder] = useState<Seat[]>([]);
  const [error, setError] = useState<string | null>(null);
  // Epoch milliseconds for this viewer's decision deadline; null hides the countdown.
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);
  const [nextHandReadiness, setNextHandReadiness] = useState<NextHandReadiness | null>(null);

  const [connectionStatus, setConnectionStatus] = useState<"idle" | "connecting" | "connected" | "disconnected">("idle");
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCount = useRef(0);
  const wsRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<StoredSession | null>(null);
  // While reconnecting, suppress errors and wait for the lobby before committing to the room.
  const reconnectingRef = useRef(false);
  // A reload restores even an empty room; re-entering the lobby offers a fresh menu.
  const resumeEvenIfSoloRef = useRef(false);
  // The host keeps its own edits; it adopts the room's settings only on the first lobby after
  // connecting, such as after a reload.
  const configSyncedRef = useRef(false);

  const resetToFreshMenu = useCallback(() => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryCount.current = 0;
    reconnectingRef.current = false;
    configSyncedRef.current = false;
    const previous = wsRef.current;
    wsRef.current = null;
    previous?.close();
    setConnectionStatus("idle");
    sessionRef.current = null;
    sessionStorage.removeItem(SESSION_KEY);
    setGameOver(false);
    setStarted(false);
    setRoomCode(null);
    setMySeat(null);
    setLobbySeats([null, null, null, null]);
    setHostSeat(0);
    setJoinOrder([]);
    setError(null);
    setGame(createGame({}));
    setDeadlineAt(null);
    setNextHandReadiness(null);
    // Reset room settings while preserving the ruleset and bot level chosen before entering the lobby.
    setConfig((c) => ({ ...defaultMatchConfig(c.ruleset), botLevel: clampBotLevel(c.ruleset, c.botLevel) }));
  }, []);

  const handleMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case "roomCreated":
      case "joined":
        sessionRef.current = { code: message.code, seat: message.seat, token: message.token };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionRef.current));
        setConnectionStatus("connected");
        retryCount.current = 0;
        setRoomCode(message.code);
        setMySeat(message.seat);
        setError(null);
        return;
      case "reconnected":
        setMySeat(message.seat);
        retryCount.current = 0;
        setConnectionStatus("connected");
        setError(null);
        return;
      case "lobby":
        // Only a page reload should silently resume a room with no other occupied seats.
        if (reconnectingRef.current) {
          reconnectingRef.current = false;
          const mySeatNow = sessionRef.current?.seat;
          const hasOtherRealSeat = message.seats.some((s, i) => i !== mySeatNow && s !== null);
          if (!hasOtherRealSeat && !resumeEvenIfSoloRef.current) {
            resetToFreshMenu();
            return;
          }
        }
        if (message.config && (message.hostSeat !== sessionRef.current?.seat || !configSyncedRef.current)) {
          setConfig(message.config);
        }
        configSyncedRef.current = true;
        if (!message.inGame) {
          setStarted(false);
          setGameOver(false);
          setDeadlineAt(null);
          setNextHandReadiness(null);
        }
        setRoomCode(message.code);
        setLobbySeats(message.seats);
        setHostSeat(message.hostSeat);
        setJoinOrder(message.joinOrder);
        return;
      case "state":
        setGame(reviveGameState(message.game));
        setGameOver(message.gameOver);
        setStarted(true);
        setDeadlineAt(message.deadlineAt);
        setNextHandReadiness(message.nextHand);
        return;
      case "error":
        if (reconnectingRef.current) {
          reconnectingRef.current = false;
          resetToFreshMenu();
          setError("This room is no longer available. Create or join a new room.");
          return;
        }
        setConnectionStatus("connected");
        setError(message.message);
        return;
    }
  }, [resetToFreshMenu]);

  const connect = useCallback(
    (onOpen: (send: (m: ClientMessage) => void) => void) => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
      const openSocket = (resume: boolean) => {
        const previous = wsRef.current;
        wsRef.current = null;
        previous?.close();
        configSyncedRef.current = false;
        setConnectionStatus("connecting");
        const ws = new WebSocket(SERVER_URL);
        wsRef.current = ws;
        const timeout = setTimeout(() => ws.close(), 10_000);
        ws.onopen = () => {
          if (wsRef.current !== ws) return;
          const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
          const session = sessionRef.current;
          if (resume && session) {
            reconnectingRef.current = true;
            resumeEvenIfSoloRef.current = true;
            send({ type: "reconnect", ...session });
          } else onOpen(send);
        };
        ws.onmessage = (event) => {
          clearTimeout(timeout);
          if (wsRef.current !== ws) return;
          handleMessage(JSON.parse(event.data as string) as ServerMessage);
        };
        ws.onerror = () => {
          if (wsRef.current === ws) setError("Couldn't reach the game server.");
        };
        ws.onclose = (event) => {
          clearTimeout(timeout);
          if (wsRef.current !== ws) return;
          wsRef.current = null;
          setConnectionStatus("disconnected");
          setDeadlineAt(null);
          if (event.code === 4001) {
            sessionRef.current = null;
            sessionStorage.removeItem(SESSION_KEY);
            setError("This seat was opened in another tab. Leave this game to continue.");
            return;
          }
          if (sessionRef.current && retryCount.current < 5) {
            const delay = Math.min(1000 * 2 ** retryCount.current++, 10_000);
            setConnectionStatus("connecting");
            retryTimer.current = setTimeout(() => openSocket(true), delay);
          } else setError("Connection lost. Reconnect to continue.");
        };
      };
      openSocket(false);
    },
    [handleMessage],
  );

  useEffect(() => () => {
    if (retryTimer.current) clearTimeout(retryTimer.current);
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close();
  }, []);

  const send = useCallback((message: ClientMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify(message));
  }, []);

  const createRoom = useCallback(
    (name: string) => connect((s) => s({ type: "createRoom", name })),
    [connect],
  );

  const joinRoom = useCallback(
    (code: string, name: string) => connect((s) => s({ type: "joinRoom", code, name })),
    [connect],
  );

  const reconnect = useCallback((options?: { resumeEvenIfSolo?: boolean }) => {
    const session = sessionRef.current ?? loadStoredSession();
    if (!session) return;
    retryCount.current = 0;
    sessionRef.current = session;
    reconnectingRef.current = true;
    resumeEvenIfSoloRef.current = options?.resumeEvenIfSolo ?? false;
    connect((s) => s({ type: "reconnect", code: session.code, seat: session.seat, token: session.token }));
  }, [connect]);

  const dispatch = useCallback((action: Action) => send({ type: "action", action }), [send]);

  const startGame = useCallback(() => send({ type: "startGame", config }), [send, config]);

  const nextHand = useCallback(() => send({ type: "nextHand" }), [send]);

  const returnToLobby = useCallback(() => send({ type: "returnToLobby" }), [send]);

  // Share the host's lobby settings; the delay batches slider drags.
  const isHost = roomCode !== null && mySeat !== null && mySeat === hostSeat;
  useEffect(() => {
    if (!isHost || started) return;
    const timer = setTimeout(() => send({ type: "updateConfig", config }), 250);
    return () => clearTimeout(timer);
  }, [isHost, started, config, connectionStatus, send]);

  // Leaving vacates the seat server-side before clearing the local session.
  const newGame = useCallback(() => {
    send({ type: "leaveRoom" });
    resetToFreshMenu();
  }, [send, resetToFreshMenu]);

  return {
    game,
    dispatch,
    startGame,
    newGame,
    nextHand,
    returnToLobby,
    config,
    setConfig,
    started,
    gameOver,
    deadlineAt,
    nextHandReadiness,
    roomCode,
    mySeat,
    lobbySeats,
    hostSeat,
    joinOrder,
    error,
    connectionStatus,
    createRoom,
    joinRoom,
    reconnect,
    // Storage reflects session presence without reading a ref during render.
    hasStoredSession: loadStoredSession() !== null,
  };
}
