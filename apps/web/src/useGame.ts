import { useCallback, useEffect, useState } from "react";
import {
  applyAction,
  bestDiscard,
  createGame,
  getLegalActions,
  nextHandConfig,
  type Action,
  type GameState,
  type Seat,
} from "@mahjong/rules-engine";

export const HUMAN_SEAT: Seat = 0;

export interface MatchConfig {
  minFan: number;
  useFlowers: boolean;
  noFlowersBonus: boolean;
  gameLengthRounds: number;
  consecutiveDealerBonus: boolean;
}

const AUTO_DELAY_MS = 600;
const DRAW_DELAY_MS = 220;

const BOT_CLAIM_CHANCE = 0.5;

function needsAutoAction(game: GameState): boolean {
  switch (game.phase) {
    case "draw":
      return true;
    case "discard":
      return game.current !== HUMAN_SEAT;
    case "claim":
      return game.pendingClaim !== null && game.pendingClaim.seat !== HUMAN_SEAT;
    case "won":
    case "draw-game":
      return false;
  }
}

function autoAction(game: GameState): Action {
  const legal = getLegalActions(game);

  if (game.phase === "discard") {
    const zimo = legal.find((a) => a.type === "zimo");
    if (zimo) return zimo;
    const flowerWin = legal.find((a) => a.type === "flower-win");
    if (flowerWin) return flowerWin;
    const gangs = legal.filter((a) => a.type === "gang");
    if (gangs.length > 0) return gangs[0]!;
  }

  if (game.phase === "claim" && game.pendingClaim) {
    const claims = legal.filter((a) => a.type === "claim");
    if (claims.length > 0) {
      if (game.pendingClaim.type === "hu" || game.pendingClaim.type === "gang") {
        return claims[0]!;
      }
      if (Math.random() < BOT_CLAIM_CHANCE) {
        return claims[Math.floor(Math.random() * claims.length)]!;
      }
    }
    const pass = legal.find((a) => a.type === "pass");
    if (pass) return pass;
  }

  const draw = legal.find((a) => a.type === "draw");
  if (draw) return draw;

  const best = bestDiscard(game.players[game.current]!);
  if (best !== null) return { type: "discard", tile: best };

  const discards = legal.filter((a) => a.type === "discard");
  return discards[Math.floor(Math.random() * discards.length)]!;
}

export function useGame() {
  const [config, setConfig] = useState<MatchConfig>({
    minFan: 3,
    useFlowers: true,
    noFlowersBonus: false,
    gameLengthRounds: 4,
    consecutiveDealerBonus: false,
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
    if (!started || !needsAutoAction(game)) return;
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
