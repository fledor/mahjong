import { useCallback, useEffect, useState } from "react";
import { applyAction, autoActingSeats, type Action, type GameState } from "@mahjong/rules-engine";
import { BOT_DELAY_MS, DEFAULT_MATCH_CONFIG, DRAW_DELAY_MS, type MatchConfig } from "@mahjong/protocol";
import { TUTORIAL_MIN_FAN, TUTORIAL_STEPS, createTutorialGame, isGameActionStep, matchesTutorialStep, playerMustAct, tutorialBotAction } from "./tutorial";
import { HUMAN_SEAT } from "./useGame";

const TUTORIAL_CONFIG: MatchConfig = { ...DEFAULT_MATCH_CONFIG, ruleset: "hongkong", minFan: TUTORIAL_MIN_FAN, timersEnabled: false };

export function useTutorial() {
  const [game, setGame] = useState<GameState>(createTutorialGame);
  const [started, setStarted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const step = TUTORIAL_STEPS[stepIndex]!;
  // Action steps hide their text until the bots have produced the moment it describes.
  const waiting = isGameActionStep(step) && !playerMustAct(game, HUMAN_SEAT);

  useEffect(() => {
    if (!started || !waiting) return;
    const seat = autoActingSeats(game, (s) => s !== HUMAN_SEAT)[0];
    if (seat === undefined) return;
    const timer = setTimeout(
      () => setGame((g) => applyAction(g, seat, tutorialBotAction(g))),
      game.phase === "draw" ? DRAW_DELAY_MS : BOT_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [game, started, waiting]);

  const dispatch = useCallback((action: Action) => {
    if (waiting || !matchesTutorialStep(step, action)) return;
    setGame((g) => applyAction(g, HUMAN_SEAT, action));
    setStepIndex((i) => i + 1);
  }, [step, waiting]);

  const next = useCallback(() => setStepIndex((i) => Math.min(i + 1, TUTORIAL_STEPS.length - 1)), []);

  const startGame = useCallback(() => {
    setGame(createTutorialGame());
    setStepIndex(0);
    setStarted(true);
  }, []);

  const newGame = useCallback(() => setStarted(false), []);
  const noop = useCallback(() => {}, []);

  return {
    game,
    dispatch,
    startGame,
    newGame,
    nextHand: noop,
    config: TUTORIAL_CONFIG,
    setConfig: noop as (update: MatchConfig | ((c: MatchConfig) => MatchConfig)) => void,
    started,
    gameOver: false,
    step,
    stepIndex,
    stepCount: TUTORIAL_STEPS.length,
    waiting,
    next,
  };
}
