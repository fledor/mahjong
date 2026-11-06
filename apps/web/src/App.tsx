import "./App.css";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { defaultMatchConfig, type MatchConfig } from "@mahjong/protocol";
import { type Ruleset, type Seat, type TileId } from "@mahjong/rules-engine";
import { MahjongSlots } from "./MahjongSlots";
import { MobileLandscapeBoard } from "./MobileLandscapeBoard";
import { ConfirmLeaveOverlay, InfoOverlay, RotateFullscreenOverlay } from "./Overlays";
import { ReferenceTopicContent } from "./RuleReference";
import { SetupScreen } from "./SetupScreen";
import { TableBoard } from "./TableBoard";
import { TileLabelContext } from "./TileLabelContext";
import { TutorialCoach, type TutorialPlacement } from "./TutorialCoach";
import { WinBanner } from "./WinBanner";
import { type BoardProps, type GameChrome, GameChromeContext } from "./gameChrome";
import { referenceTopicList } from "./referenceTopics";
import type { GameMode, StartPhase } from "./screens";
import { titleClickWindow } from "./slotMachine";
import { isMuted, playClickSound, setMuted } from "./sound";
import { isGameActionStep, type TutorialLayout } from "./tutorial";
import { useDiscardFlash } from "./useDiscardFlash";
import { HUMAN_SEAT, loadStoredSolo, useGame } from "./useGame";
import { hasStoredOnlineSession, useMultiplayerGame } from "./useMultiplayerGame";
import { HONGKONG_TUTORIAL } from "./tutorials/hongkong";
import { tutorialFor } from "./tutorials";
import { useTutorial } from "./useTutorial";
import { useFullscreen, useIsMobile, useOrientationLock, usePortraitLayout } from "./useViewport";

// Keep START_SWEEP_MS in sync with the sweep and reveal durations in App.css.
const START_TILE_DESPAWN_MS = 680;
const START_SWEEP_MS = 300;
// Return to the menu if the online start request does not produce a game before this timeout.
const START_WAIT_TIMEOUT_MS = 8000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(check: () => boolean, timeoutMs: number, pollMs = 50): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() >= deadline) return false;
    await delay(pollMs);
  }
  return true;
}

/* Explanations prefer centre stage; during play and on the score card the card starts aside. The
 * coach moves further down the list when a position would cover what the step explains. */
function tutorialPlacements(layout: TutorialLayout, won: boolean, aside: boolean): TutorialPlacement[] {
  if (layout === "portrait") return won || aside ? ["top", "bottom", "center"] : ["center", "top", "bottom"];
  if (layout === "landscape") return won ? ["right", "left", "bottom"] : aside ? ["left", "right", "center"] : ["center", "left", "right"];
  return won ? ["bottom", "top", "left"] : aside ? ["top", "bottom", "left", "center"] : ["center", "top", "bottom", "left"];
}

function App() {
  const [slotsOpen, setSlotsOpen] = useState(false);
  const titleClicks = useRef<number[]>([]);
  // Both hooks must run unconditionally. The multiplayer hook connects only when requested.
  const [mode, setMode] = useState<GameMode | null>(() => {
    if (hasStoredOnlineSession()) return "online";
    if (loadStoredSolo()?.started) return "solo";
    return null;
  });
  // Distinguish restoring a page session from re-entering the lobby during the same visit.
  const isInitialOnlineResume = useRef(mode === "online");
  // Mirrors sound.ts's persisted flag so toggling re-renders the mute control.
  const [muted, setMutedState] = useState(() => isMuted());
  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };

  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  // The ruleset is selected before entering either setup flow.
  const [ruleset, setRuleset] = useState<Ruleset>(() => loadStoredSolo()?.config.ruleset ?? "hongkong");

  // Consume invite parameters once so a later reload can resume the resulting session.
  const [inviteRoomCode, setInviteRoomCode] = useState<string | null>(null);
  useEffect(() => {
    const room = new URLSearchParams(window.location.search).get("room");
    if (room) {
      setInviteRoomCode(room);
      setMode("online");
      window.history.replaceState(null, "", window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const solo = useGame();
  const online = useMultiplayerGame();
  const isMobile = useIsMobile();
  const isPortrait = usePortraitLayout();
  // Falls back to Hong Kong where no script exists; the setup screen offers the tutorial only for scripted rulesets.
  const tutorial = useTutorial(isMobile, tutorialFor(ruleset) ?? HONGKONG_TUTORIAL);
  const inTutorial = mode === "tutorial";
  // Choosing another ruleset resets both setup screens to its defaults.
  useEffect(() => {
    const apply = (c: MatchConfig) => (c.ruleset === ruleset ? c : defaultMatchConfig(ruleset));
    solo.setConfig(apply);
    online.setConfig(apply);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleset]);
  const active = mode === "online" ? online : inTutorial ? tutorial : solo;
  const { game, dispatch, nextHand, config, started, gameOver } = active;

  useEffect(() => {
    if (!started) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setConfirmLeaveOpen((open) => !open);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [started]);
  // Use a history entry to intercept browser back and show the leave confirmation.
  useEffect(() => {
    if (!started) return;
    window.history.pushState({ mahjongGame: true }, "");
    const onPopState = () => {
      setConfirmLeaveOpen((open) => !open);
      window.history.pushState({ mahjongGame: true }, "");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [started]);
  // Reset the solo hook as well as the screen mode so its started state cannot reopen the game.
  const leaveGame =
    mode === "online"
      ? online.newGame
      : () => {
          solo.newGame();
          tutorial.newGame();
          setMode(null);
        };
  // The brand returns to the mode picker; leaving an online game returns to its lobby.
  const goHome = () => {
    if (mode === "online") online.newGame();
    else if (mode === "solo") solo.newGame();
    else if (inTutorial) tutorial.newGame();
    setMode(null);
  };
  // Keep reference groups mutually exclusive to limit the column's height.
  const [openReferencePanel, setOpenReferencePanel] = useState<string | null>(null);
  // Track overlay visibility separately from the selected topic; null means the topic list.
  const [infoOverlayOpen, setInfoOverlayOpen] = useState(false);
  // Wait for the game to start, despawn the menu tiles, then reveal the board and its controls.
  const [startPhase, setStartPhase] = useState<StartPhase>("idle");
  const startedRef = useRef(started);
  useEffect(() => {
    startedRef.current = started;
  }, [started]);
  const startTransitionIdRef = useRef(0);
  const beginStartTransition = useCallback((doStart: () => void, animate: boolean) => {
    const id = ++startTransitionIdRef.current;
    const stillCurrent = () => startTransitionIdRef.current === id;
    // Every game starts with its reference panels closed.
    setOpenReferencePanel(null);
    setInfoOverlayOpen(false);
    doStart();
    if (!animate) {
      // Skip the decorative start sequence on mobile.
      return;
    }
    setStartPhase("despawning");
    (async () => {
      await delay(START_TILE_DESPAWN_MS);
      const ok = await waitUntil(() => startedRef.current, START_WAIT_TIMEOUT_MS);
      if (!stillCurrent()) return;
      if (!ok) {
        // Keep the menu and its error message if the game did not start.
        setStartPhase("idle");
        return;
      }
      setStartPhase("sweeping");
      await delay(START_SWEEP_MS);
      if (!stillCurrent()) return;
      setStartPhase("idle");
    })();
  }, []);
  // Keep the menu mounted through despawning so its ambient tiles can finish animating.
  const showMenu = !started || startPhase === "despawning";
  // Capture reaches controls inside dialogs that stop click propagation.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const control = e.target instanceof Element
        ? e.target.closest('button, input[type="checkbox"], input[type="radio"]')
        : null;
      if (control && !control.matches(':disabled, [aria-disabled="true"]')) playClickSound();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  // Online clients may occupy any seat; all board positions are relative to this one.
  const mySeat: Seat = mode === "online" ? (online.mySeat ?? HUMAN_SEAT) : HUMAN_SEAT;

  const deadlineAt = mode === "online" ? online.deadlineAt : null;

  const onlineRealCount = online.lobbySeats.filter((s) => s !== null).length;
  const onlineBotCount = 4 - onlineRealCount;
  // Solo bot labels must not inherit online room names.
  const onlineLobbySeats = mode === "online" ? online.lobbySeats : undefined;

  const discardFlash = useDiscardFlash(game, mySeat);
  const onDiscard = (tile: TileId, origin?: { x: number; y: number }) => {
    discardFlash.setOrigin(origin ?? null);
    dispatch({ type: "discard", tile });
  };
  const tutorialStep = inTutorial && started ? tutorial.step : null;
  const tutorialLayout: TutorialLayout = !isMobile ? "desktop" : isPortrait ? "portrait" : "landscape";
  // A tutorial step allows exactly the discard it explains.
  const tutorialBoard = tutorialStep ? {
    stepIndex: tutorial.stepIndex,
    stepCount: tutorial.stepCount,
    tiles: tutorialStep.highlight && !tutorial.waiting ? new Set(tutorialStep.highlight) : null,
    discardable: new Set(tutorialStep.expect?.type === "discard" ? [tutorialStep.expect.tile] : []),
  } : null;
  const { isFullscreen, isInstalled, isSupported: fullscreenSupported, toggleFullscreen } = useFullscreen();
  const { isSupported: orientationLockSupported, toggleOrientation } = useOrientationLock();
  // Offer fullscreen when entering landscape during a game, where browser chrome limits height.
  const [rotatePromptDismissed, setRotatePromptDismissed] = useState(false);
  useEffect(() => {
    if (isPortrait) setRotatePromptDismissed(false);
  }, [isPortrait]);
  const rotateFullscreenPromptOpen =
    !showMenu && isMobile && fullscreenSupported && !isInstalled && !isPortrait && !isFullscreen && !rotatePromptDismissed;
  // Reuse the same fullscreen control on the menu and board.
  const fullscreenButton = isMobile && fullscreenSupported && (
    <button
      type="button"
      className={`fullscreen-button${isFullscreen ? " fullscreen-button--active" : ""}`}
      onClick={toggleFullscreen}
      data-fullscreen-toggle
      aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
    >
      <span className="fullscreen-bracket fullscreen-bracket--tl" />
      <span className="fullscreen-bracket fullscreen-bracket--br" />
    </button>
  );
  // Only offer orientation locking in fullscreen, where mobile browsers permit it.
  const rotateButton = isMobile && orientationLockSupported && isFullscreen && (
    <button
      type="button"
      className={`rotate-button${isPortrait ? " rotate-button--portrait" : ""}`}
      onClick={toggleOrientation}
      aria-label="Rotate screen"
    >
      <span className="pixel-rotate-icon" />
    </button>
  );
  // Tile labels are a display preference and remain editable during play.
  const [showTileLabels, setShowTileLabels] = useState(false);
  const toggleTileLabels = () => {
    setShowTileLabels((v) => !v);
    if (inTutorial && tutorial.step.expect?.type === "labels") tutorial.next();
  };

  const board: BoardProps = {
    game,
    mySeat,
    dispatch,
    onDiscard,
    flash: discardFlash.flash,
    lobbySeats: onlineLobbySeats,
    deadlineAt,
    tutorial: tutorialBoard,
  };
  const chrome: GameChrome = {
    showTileLabels,
    toggleTileLabels,
    muted,
    toggleMuted,
    fullscreen: { supported: fullscreenSupported, active: isFullscreen, toggle: toggleFullscreen },
    openInfo: () => setInfoOverlayOpen(true),
    openLeaveConfirm: () => setConfirmLeaveOpen(true),
    leaveGame,
  };

  const connectionNotice = mode === "online" && online.connectionStatus === "disconnected" ? (
    <output className="connection-notice">
      <span>{online.error ?? "Connection lost."}</span>
      {online.hasStoredSession && (
        <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => online.reconnect({ resumeEvenIfSolo: true })}>Reconnect</button>
      )}
    </output>
  ) : null;

  const countTitleClick = () => {
    titleClicks.current = titleClickWindow(titleClicks.current, performance.now());
    if (titleClicks.current.length >= 8) {
      titleClicks.current = [];
      setSlotsOpen(true);
    }
  };
  if (slotsOpen) return <MahjongSlots onBack={() => setSlotsOpen(false)} muted={muted} onToggleMuted={toggleMuted} />;

  // Keep one menu shell mounted so background animations and the brand remain stable between screens.
  if (showMenu) {
    return (
      <GameChromeContext.Provider value={chrome}>
      <SetupScreen
        mode={mode}
        setMode={setMode}
        ruleset={ruleset}
        setRuleset={setRuleset}
        online={online}
        soloConfig={solo.config}
        setSoloConfig={solo.setConfig}
        inviteRoomCode={inviteRoomCode}
        resumeOnline={isInitialOnlineResume.current}
        isMobile={isMobile}
        isPortrait={isPortrait}
        startPhase={startPhase}
        screenControls={<>{fullscreenButton}{rotateButton}</>}
        onHome={goHome}
        onTitleClick={countTitleClick}
        onStart={{
          solo: () => beginStartTransition(solo.startGame, !isMobile),
          online: () => beginStartTransition(online.startGame, !isMobile),
          tutorial: () => beginStartTransition(tutorial.startGame, !isMobile),
        }}
      />
      </GameChromeContext.Provider>
    );
  }

  const infoTopics = referenceTopicList(game).map((topic) => ({
    ...topic,
    content: () => <ReferenceTopicContent topic={topic.key} game={game} isMobile={isMobile} />,
  }));

  // The shared safe-area values are frozen at mount, so add portrait fullscreen clearance here.
  const portraitFullscreenNudge = isMobile && isPortrait && isFullscreen ? "14px" : "0px";

  return (
    <GameChromeContext.Provider value={chrome}>
    <TileLabelContext.Provider value={showTileLabels}>
    <div
      className="app-shell"
      style={{ "--portrait-nudge": portraitFullscreenNudge } as CSSProperties}
    >
      {connectionNotice}
      <div className="crt-overlay" />
      <div className="vignette-overlay" />
      {startPhase === "sweeping" && <div className="crt-sweep-line" />}

      {isMobile && !isPortrait ? (
        <MobileLandscapeBoard {...board} />
      ) : (
        <TableBoard
          {...board}
          config={config}
          online={mode === "online" ? { realCount: onlineRealCount, botCount: onlineBotCount, roomCode: online.roomCode } : null}
          isMobile={isMobile}
          sweeping={startPhase === "sweeping"}
          openReferencePanel={openReferencePanel}
          setOpenReferencePanel={setOpenReferencePanel}
        />
      )}

      {isMobile && (
        <>
          {fullscreenButton}
          {rotateButton}
          {infoOverlayOpen && (
            <InfoOverlay
              topics={infoTopics}
              openTopic={openReferencePanel}
              onOpenTopic={setOpenReferencePanel}
              onClose={() => {
                setInfoOverlayOpen(false);
                setOpenReferencePanel(null);
              }}
            />
          )}
        </>
      )}

      <WinBanner
        game={game}
        mySeat={mySeat}
        lobbySeats={onlineLobbySeats}
        nextHandReadiness={mode === "online" ? online.nextHandReadiness : null}
        onNext={nextHand}
        onNewGame={leaveGame}
        onBackToLobby={mode === "online" ? online.returnToLobby : undefined}
        gameOver={gameOver}
        tutorialFinish={inTutorial ? {
          visible: tutorial.step.finish === true,
          onPlaySolo: () => {
            tutorial.newGame();
            setMode("solo");
            solo.startGame();
          },
          onMenu: goHome,
        } : undefined}
      />
      {/* Stands aside while the player explores reference panels or confirms leaving. */}
      {inTutorial && started && !infoOverlayOpen && openReferencePanel === null && !confirmLeaveOpen && (
        <TutorialCoach
          step={tutorial.step}
          stepIndex={tutorial.stepIndex}
          stepCount={tutorial.stepCount}
          waiting={tutorial.waiting}
          layout={tutorialLayout}
          // Explanations sit centre stage. During play the card clears the hand; on the score card it
          // clears the fan list.
          placements={tutorialPlacements(tutorialLayout, game.phase === "won", tutorial.step.placement === "aside" || isGameActionStep(tutorial.step))}
          onNext={tutorial.next}
        />
      )}
      {confirmLeaveOpen && (
        <ConfirmLeaveOverlay
          onConfirm={() => {
            setConfirmLeaveOpen(false);
            goHome();
          }}
          onCancel={() => setConfirmLeaveOpen(false)}
        />
      )}
      {rotateFullscreenPromptOpen && !confirmLeaveOpen && (
        <RotateFullscreenOverlay
          onConfirm={() => {
            toggleFullscreen();
            setRotatePromptDismissed(true);
          }}
          onCancel={() => setRotatePromptDismissed(true)}
        />
      )}
    </div>
    </TileLabelContext.Provider>
    </GameChromeContext.Provider>
  );
}

export default App;
