import { useCallback, useRef, useState } from "react";
import {
  createGame,
  SIMPLIFIED_WENZHOU_RULES,
  type Action,
  type GameState,
  type Seat,
} from "@mahjong/rules-engine";
import {
  reviveGameState,
  type ClientMessage,
  type LobbySeat,
  type MatchConfig,
  type ServerMessage,
} from "@mahjong/protocol";

const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? `ws://${window.location.hostname}:8080`;

const DEFAULT_CONFIG: MatchConfig = {
  ruleset: "hongkong",
  minFan: 3,
  useFlowers: true,
  noFlowersBonus: false,
  gameLengthRounds: 4,
  consecutiveDealerBonus: false,
  timersEnabled: true,
  timeBankSeconds: 20,
  timeBankIncrementSeconds: 3,
  wenzhouRules: SIMPLIFIED_WENZHOU_RULES,
};

interface StoredSession {
  code: string;
  seat: Seat;
  token: string;
}

const SESSION_KEY = "mahjong-mp-session";

function loadStoredSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

export function hasStoredOnlineSession(): boolean {
  return loadStoredSession() !== null;
}

export function useMultiplayerGame() {
  const [config, setConfig] = useState<MatchConfig>(DEFAULT_CONFIG);
  const [game, setGame] = useState<GameState>(() => createGame({}));
  const [gameOver, setGameOver] = useState(false);
  const [started, setStarted] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [mySeat, setMySeat] = useState<Seat | null>(null);
  const [lobbySeats, setLobbySeats] = useState<(LobbySeat | null)[]>([null, null, null, null]);
  const [error, setError] = useState<string | null>(null);
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const sessionRef = useRef<StoredSession | null>(null);
  const reconnectingRef = useRef(false);
  const resumeEvenIfSoloRef = useRef(false);

  const resetToFreshMenu = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    sessionRef.current = null;
    sessionStorage.removeItem(SESSION_KEY);
    setStarted(false);
    setRoomCode(null);
    setMySeat(null);
    setLobbySeats([null, null, null, null]);
    setError(null);
    setGame(createGame({}));
    setDeadlineAt(null);
    setConfig((c) => ({ ...DEFAULT_CONFIG, ruleset: c.ruleset, useFlowers: c.ruleset === "hongkong" }));
  }, []);

  const handleMessage = useCallback((message: ServerMessage) => {
    switch (message.type) {
      case "roomCreated":
        sessionRef.current = { code: message.code, seat: message.seat, token: message.token };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionRef.current));
        setRoomCode(message.code);
        setMySeat(message.seat);
        setError(null);
        return;
      case "joined":
        sessionRef.current = { code: message.code, seat: message.seat, token: message.token };
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(sessionRef.current));
        setRoomCode(message.code);
        setMySeat(message.seat);
        setError(null);
        return;
      case "reconnected":
        setMySeat(message.seat);
        setError(null);
        return;
      case "lobby":
        if (reconnectingRef.current) {
          reconnectingRef.current = false;
          const mySeatNow = sessionRef.current?.seat;
          const hasOtherRealSeat = message.seats.some((s, i) => i !== mySeatNow && s !== null);
          if (!hasOtherRealSeat && !resumeEvenIfSoloRef.current) {
            resetToFreshMenu();
            return;
          }
        }
        setRoomCode(message.code);
        setLobbySeats(message.seats);
        return;
      case "state":
        setGame(reviveGameState(message.game));
        setGameOver(message.gameOver);
        setStarted(true);
        setDeadlineAt(message.deadlineAt);
        return;
      case "error":
        if (reconnectingRef.current) {
          reconnectingRef.current = false;
          resetToFreshMenu();
          return;
        }
        setError(message.message);
        return;
    }
  }, [resetToFreshMenu]);

  const connect = useCallback(
    (onOpen: (send: (m: ClientMessage) => void) => void) => {
      wsRef.current?.close();
      const ws = new WebSocket(SERVER_URL);
      const send = (m: ClientMessage) => ws.send(JSON.stringify(m));
      ws.onopen = () => onOpen(send);
      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        handleMessage(JSON.parse(event.data as string) as ServerMessage);
      };
      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        if (reconnectingRef.current) {
          reconnectingRef.current = false;
          resetToFreshMenu();
          return;
        }
        setError("Couldn't reach the game server. Check your connection and try again.");
      };
      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
      };
      wsRef.current = ws;
    },
    [handleMessage, resetToFreshMenu],
  );

  const send = useCallback((message: ClientMessage) => {
    wsRef.current?.send(JSON.stringify(message));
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
    sessionRef.current = session;
    reconnectingRef.current = true;
    resumeEvenIfSoloRef.current = options?.resumeEvenIfSolo ?? false;
    connect((s) => s({ type: "reconnect", code: session.code, seat: session.seat, token: session.token }));
  }, [connect]);

  const dispatch = useCallback((action: Action) => send({ type: "action", action }), [send]);

  const startGame = useCallback(() => send({ type: "startGame", config }), [send, config]);

  const nextHand = useCallback(() => send({ type: "nextHand" }), [send]);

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
    config,
    setConfig,
    started,
    gameOver,
    deadlineAt,
    roomCode,
    mySeat,
    lobbySeats,
    error,
    createRoom,
    joinRoom,
    reconnect,
    hasStoredSession: loadStoredSession() !== null,
  };
}
