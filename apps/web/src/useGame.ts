import { useCallback, useEffect, useState } from "react";
import {
  applyAction,
  autoAction,
  createGame,
  needsAutoAction,
  nextHandConfig,
  type Action,
  type GameState,
  type Seat,
} from "@mahjong/rules-engine";
import type { MatchConfig } from "@mahjong/protocol";

export const HUMAN_SEAT: Seat = 0;

const AUTO_DELAY_MS = 600;
const DRAW_DELAY_MS = 220;

const isBotSeat = (seat: Seat) => seat !== HUMAN_SEAT;

export function useGame() {
  const [config, setConfig] = useState<MatchConfig>({
    minFan: 3,
    useFlowers: true,
    noFlowersBonus: false,
    gameLengthRounds: 4,
    consecutiveDealerBonus: false,
    timersEnabled: true,
    timeBankSeconds: 20,
    timeBankIncrementSeconds: 3,
  });
  const [game, setGame] = useState<GameState>(() => createGame(config));
  const [started, setStarted] = useState(false);

  const gameOver =
    config.gameLengthRounds > 0 &&
    (game.phase === "won" || game.phase === "draw-game") &&
    game.roundsCompleted >= config.gameLengthRounds;

  const dispatch = useCallback((action: Action) => {
    setGame((g) => applyAction(g, action));
  }, []);

  useEffect(() => {
    if (!started || !needsAutoAction(game, isBotSeat)) return;
    const delay = game.phase === "draw" ? DRAW_DELAY_MS : AUTO_DELAY_MS;
    const timer = setTimeout(() => dispatch(autoAction(game)), delay);
    return () => clearTimeout(timer);
  }, [game, dispatch, started]);

  // Rule toggles are locked once a match starts; "New game" returns to setup.
  const startGame = useCallback(() => {
    setGame(createGame(config));
    setStarted(true);
  }, [config]);

  const newGame = useCallback(() => setStarted(false), []);

  const nextHand = useCallback(() => setGame((g) => createGame(nextHandConfig(g))), []);

  return { game, dispatch, startGame, newGame, nextHand, config, setConfig, started, gameOver };
}
