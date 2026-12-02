import { useCallback, useEffect, useState } from "react";
import {
  applyAction,
  autoAction,
  autoActingSeats,
  createGame,
  nextHandConfig,
  type Action,
  type GameConfig,
  type GameState,
  type Seat,
} from "@mahjong/rules-engine";
import {
  BOT_DELAY_MS,
  DEFAULT_MATCH_CONFIG,
  DRAW_DELAY_MS,
  isMatchConfig,
  OVERRIDE_DELAY_MS,
  jsonReplacer,
  matchIsOver,
  normalizeMatchConfig,
  reviveGameState,
  type MatchConfig,
} from "@mahjong/protocol";

export const HUMAN_SEAT: Seat = 0;

/* A new solo match starts with a random dealer, so the player begins on a random seat wind as in an
 * online room. */
export function soloMatchConfig(config: MatchConfig, random = Math.random): GameConfig {
  return { ...normalizeMatchConfig(config), dealer: Math.floor(random() * 4) as Seat };
}

interface StoredSoloSession {
  config: MatchConfig;
  game: GameState;
  started: boolean;
}

const SOLO_SESSION_KEY = "mahjong-solo-session";

// Scope saved games to this tab while allowing reloads to resume them. App reads this before
// selecting its initial screen.
export function loadStoredSolo(): StoredSoloSession | null {
  try {
    const raw = sessionStorage.getItem(SOLO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSoloSession;
    if (!isMatchConfig(parsed.config)) return null;
    return {
      ...parsed,
      config: normalizeMatchConfig(parsed.config),
      game: reviveGameState(parsed.game),
    };
  } catch {
    return null;
  }
}

const isBotSeat = (seat: Seat) => seat !== HUMAN_SEAT;

export function useGame() {
  // Hydrate game, config, and started from one parse so restored state stays consistent.
  const [stored] = useState(loadStoredSolo);
  const [config, setConfig] = useState<MatchConfig>(() => stored?.config ?? DEFAULT_MATCH_CONFIG);
  const [game, setGame] = useState<GameState>(() => stored?.game ?? createGame(config));
  const [started, setStarted] = useState(() => stored?.started ?? false);

  // Persist only active games; leaving the game removes the resumable session.
  useEffect(() => {
    if (!started) {
      sessionStorage.removeItem(SOLO_SESSION_KEY);
      return;
    }
    try {
      sessionStorage.setItem(SOLO_SESSION_KEY, JSON.stringify({ config, game, started }, jsonReplacer));
    } catch {
      // Storage failures leave the current game playable without reload recovery.
    }
  }, [config, game, started]);

  const gameOver = matchIsOver(game, config.gameLengthRounds);

  const dispatch = useCallback((action: Action) => {
    setGame((g) => applyAction(g, HUMAN_SEAT, action));
  }, []);

  useEffect(() => {
    if (!started) return;
    const seats = autoActingSeats(game, isBotSeat);
    if (seats.length === 0) return;
    // Use separate pacing for automatic draws, bot decisions, and provisional claims.
    const overrideWindow = game.phase === "claim" && game.provisionalClaim !== null;
    const delay = game.phase === "draw" ? DRAW_DELAY_MS : overrideWindow ? OVERRIDE_DELAY_MS : BOT_DELAY_MS;
    // Schedule each bot independently so claim decisions can proceed together.
    const timers = seats.map((seat) =>
      setTimeout(() => {
        setGame((g) => {
          // Another bot's timer may already have resolved the claim or changed the phase.
          if (!autoActingSeats(g, isBotSeat).includes(seat)) return g;
          return applyAction(g, seat, autoAction(g, seat, { level: config.botLevel }));
        });
      }, delay),
    );
    return () => timers.forEach(clearTimeout);
  }, [game, started, config.botLevel]);

  // Rule toggles are locked once a match starts; "New game" returns to setup.
  const startGame = useCallback(() => {
    setGame(createGame(soloMatchConfig(config)));
    setStarted(true);
  }, [config]);

  const newGame = useCallback(() => setStarted(false), []);

  const nextHand = useCallback(() => setGame((g) => createGame(nextHandConfig(g))), []);

  return { game, dispatch, startGame, newGame, nextHand, config, setConfig, started, gameOver };
}
