import { useCallback, useEffect, useMemo, useState } from "react";
import { applyAction, autoActingSeats, type Action, type GameState } from "@mahjong/rules-engine";
import { BOT_DELAY_MS, defaultMatchConfig, DRAW_DELAY_MS, type MatchConfig } from "@mahjong/protocol";
import { isGameActionStep, matchesTutorialStep, playerMustAct, tutorialBotAction, type TutorialScript, type TutorialStep } from "./tutorial";
import { markBasicsFinished } from "./tutorialProgress";
import { HUMAN_SEAT } from "./useGame";

/* Index into the full script, so switching layouts mid-tutorial keeps the player's place. */
function firstShown(steps: TutorialStep[], index: number, isMobile: boolean): number {
  while (index < steps.length - 1 && isMobile && steps[index]!.desktopOnly) index++;
  return index;
}

export function useTutorial(isMobile: boolean, script: TutorialScript) {
  const steps = script.steps;
  const config = useMemo<MatchConfig>(() => ({ ...defaultMatchConfig(script.ruleset), ...script.config, timersEnabled: false }), [script]);
  const [game, setGame] = useState<GameState>(script.createGame);
  const [started, setStarted] = useState(false);
  const [rawIndex, setRawIndex] = useState(0);
  const scriptIndex = firstShown(steps, rawIndex, isMobile);
  const step = steps[scriptIndex]!;
  const shown = steps.filter((s) => !(isMobile && s.desktopOnly));
  // Action steps hide their text until the bots have produced the moment it describes.
  const waiting = isGameActionStep(step) && !playerMustAct(game, HUMAN_SEAT);

  useEffect(() => {
    if (started && step.finish && script.ruleset === "hongkong") markBasicsFinished();
  }, [started, step, script]);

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
    setRawIndex(firstShown(steps, scriptIndex + 1, isMobile));
  }, [step, steps, waiting, scriptIndex, isMobile]);

  const next = useCallback(
    () => setRawIndex(firstShown(steps, Math.min(scriptIndex + 1, steps.length - 1), isMobile)),
    [steps, scriptIndex, isMobile],
  );

  const startGame = useCallback(() => {
    setGame(script.createGame());
    setRawIndex(0);
    setStarted(true);
  }, [script]);

  const newGame = useCallback(() => setStarted(false), []);
  const noop = useCallback(() => {}, []);

  return {
    game,
    dispatch,
    startGame,
    newGame,
    nextHand: noop,
    config,
    setConfig: noop as (update: MatchConfig | ((c: MatchConfig) => MatchConfig)) => void,
    started,
    gameOver: false,
    step,
    stepIndex: shown.indexOf(step),
    stepCount: shown.length,
    waiting,
    next,
  };
}
