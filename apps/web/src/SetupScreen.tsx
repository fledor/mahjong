import { Fragment, type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import type { MatchConfig } from "@mahjong/protocol";
import type { Ruleset } from "@mahjong/rules-engine";
import { AmbientTileLayer } from "./AmbientTileLayer";
import { CatchStrip } from "./CatchStrip";
import { MatchConfigFields } from "./MatchSettings";
import { LAST_NAME_KEY, NameField, OnlineLobby, RoomCodeDisplay } from "./OnlineLobby";
import { AboutOverlay } from "./Overlays";
import { PatternTooltip } from "./PatternTooltip";
import { useGameChrome } from "./gameChrome";
import { RULESET_LABEL, RULESETS } from "./rulesets";
import type { GameMode, StartPhase } from "./screens";
import { hasFinishedBasics } from "./tutorialProgress";
import { tutorialFor } from "./tutorials";
import { useMultiplayerGame } from "./useMultiplayerGame";
import { useTileCatch } from "./useTileCatch";

/* The mode picker, solo settings and online lobby. */
export function SetupScreen({
  mode,
  setMode,
  ruleset,
  setRuleset,
  online,
  soloConfig,
  setSoloConfig,
  inviteRoomCode,
  resumeOnline,
  isMobile,
  isPortrait,
  startPhase,
  screenControls,
  onHome,
  onTitleClick,
  onStart,
}: {
  mode: GameMode | null;
  setMode: (mode: GameMode | null) => void;
  ruleset: Ruleset;
  setRuleset: (ruleset: Ruleset) => void;
  online: ReturnType<typeof useMultiplayerGame>;
  soloConfig: MatchConfig;
  setSoloConfig: (config: MatchConfig) => void;
  inviteRoomCode: string | null;
  /* A restored page session resumes even a room with no other players. */
  resumeOnline: boolean;
  isMobile: boolean;
  isPortrait: boolean;
  /* While the menu despawns its content stays hidden. */
  startPhase: StartPhase;
  /* Fullscreen and rotation buttons shared with the board. */
  screenControls: ReactNode;
  onHome: () => void;
  onTitleClick: () => void;
  onStart: { solo: () => void; online: () => void; tutorial: () => void };
}) {
  const { muted, toggleMuted } = useGameChrome();
  const [aboutOpen, setAboutOpen] = useState(false);
  const tileCatch = useTileCatch();
  const [hoveredRuleset, setHoveredRuleset] = useState<Ruleset | null>(null);
  // Inside a room the host's settings decide the ruleset.
  const rulesetName = RULESET_LABEL[mode === "online" && online.roomCode !== null ? online.config.ruleset : ruleset];
  // Measure the content footprint so ambient tiles avoid the menu.
  const menuContentRef = useRef<HTMLDivElement>(null);
  const topControlsRef = useRef<HTMLDivElement>(null);
  // Align About with the centered brand box in phone landscape using its measured position.
  const brandBoxElRef = useRef<HTMLDivElement | null>(null);
  const brandBoxObserverRef = useRef<ResizeObserver | null>(null);
  const updateBrandLeft = useCallback(() => {
    const el = brandBoxElRef.current;
    if (!el) return;
    document.documentElement.style.setProperty("--brand-left", `${el.getBoundingClientRect().left}px`);
  }, []);
  const setBrandBoxRef = useCallback(
    (el: HTMLDivElement | null) => {
      brandBoxObserverRef.current?.disconnect();
      brandBoxObserverRef.current = null;
      brandBoxElRef.current = el;
      if (!el) return;
      updateBrandLeft();
      const ro = new ResizeObserver(updateBrandLeft);
      ro.observe(el);
      brandBoxObserverRef.current = ro;
    },
    [updateBrandLeft],
  );
  // A rotation can move the brand without resizing it, so observe viewport changes too.
  useEffect(() => {
    window.addEventListener("resize", updateBrandLeft);
    return () => window.removeEventListener("resize", updateBrandLeft);
  }, [updateBrandLeft]);
  // Mobile landscape shows the name field beside the brand rather than in the lobby card.
  const [onlineName, setOnlineName] = useState(() => localStorage.getItem(LAST_NAME_KEY) ?? "");
  const [onlineNameError, setOnlineNameError] = useState(false);
  const setOnlineNameChecked = (value: string) => {
    setOnlineName(value);
    setOnlineNameError(false);
    localStorage.setItem(LAST_NAME_KEY, value);
  };
  // Other rulesets' tutorials skip the basics, so offer the Hong Kong one first.
  const [askBasics, setAskBasics] = useState(false);
  // Hide menu content while its background tiles finish despawning.
  const menuHidden = startPhase !== "idle";
  return (
      <div className="app-shell">
        <div className="crt-overlay" />
        <div className="vignette-overlay" />
        {!isMobile && <AmbientTileLayer forceDespawn={startPhase === "despawning"} avoidRefs={[menuContentRef, topControlsRef]} catching={tileCatch.catching} />}
        {!isMobile && startPhase === "idle" && (tileCatch.state.melds.length > 0 || tileCatch.state.flowers.length > 0 || tileCatch.state.win) && (
          <CatchStrip state={tileCatch.state} best={tileCatch.best} onClear={tileCatch.clear} />
        )}
        <div className="top-right-controls" ref={topControlsRef}>
          <button type="button" className="about-button" onClick={toggleMuted}>
            {muted ? "Muted" : "Sound"}
          </button>
          <button type="button" className="about-button" onClick={() => setAboutOpen(true)}>
            About
          </button>
        </div>
        {aboutOpen && <AboutOverlay onClose={() => setAboutOpen(false)} />}
        {screenControls}
        <div className={`setup-shell${menuHidden ? " setup-shell--hidden" : ""}`}>
          <div className="setup-shell-content" ref={menuContentRef}>
          <div className="setup-shell-stack">
          <div className="brand-box" ref={setBrandBoxRef} onClickCapture={onTitleClick}>
            <button type="button" className="brand-title brand-title--hero" onClick={() => { setAboutOpen(false); onHome(); }}>
              MAHJONG
            </button>
          </div>
          {/* Mobile landscape has no room for the name field in the lobby card. */}
          {isMobile && !isPortrait && mode === "online" && online.roomCode === null && (
            <div className="setup-card landscape-name-field">
              <NameField name={onlineName} setNameChecked={setOnlineNameChecked} nameError={onlineNameError} />
            </div>
          )}
          </div>
          {mode === null ? (
            <div className="setup-shell-stack">
              <div className="setup-card ruleset-picker ruleset-picker--choices">
                {RULESETS.map((r, i) => (
                  <Fragment key={r.id}>
                    {i % 2 === 1 && <div className="setup-column-divider" />}
                    <div
                      className="ruleset-card-wrap"
                      onMouseEnter={() => setHoveredRuleset(r.id)}
                      onMouseLeave={() => setHoveredRuleset(null)}
                    >
                      <button
                        type="button"
                        className={`ruleset-card${ruleset === r.id ? " ruleset-card--selected" : ""}`}
                        onClick={() => {
                          setAskBasics(false);
                          setRuleset(r.id);
                        }}
                      >
                        <span className="ruleset-card-name">{r.name}</span>
                      </button>
                      {hoveredRuleset === r.id && (
                        // The tooltip's pre-line style keeps the tagline's line break.
                        <PatternTooltip
                          tiles={[]}
                          description={`${r.descriptor}\n${r.blurb}`}
                          placement="below-center"
                        />
                      )}
                    </div>
                  </Fragment>
                ))}
              </div>
              <div className="setup-card setup-card--modes">
                <button type="button" className="btn-pixel" onClick={() => setMode("solo")}>
                  Play solo
                </button>
                <button type="button" className="btn-pixel btn-pixel--ghost" onClick={() => setMode("online")}>
                  Play online
                </button>
                {tutorialFor(ruleset) && (
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--ghost"
                    onClick={() => {
                      if (ruleset !== "hongkong" && !hasFinishedBasics()) {
                        setAskBasics(true);
                        return;
                      }
                      setMode("tutorial");
                      onStart.tutorial();
                    }}
                  >
                    Tutorial
                  </button>
                )}
              </div>
              {askBasics && (
                <div className="setup-card setup-card--modes">
                  <p className="setup-note">
                    This tutorial assumes you know the basics from the Hong Kong tutorial: suits, melds, claims and turn order.
                  </p>
                  <div className="win-actions">
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={() => {
                        setRuleset("hongkong");
                        setAskBasics(false);
                      }}
                    >
                      Hong Kong first
                    </button>
                    <button
                      type="button"
                      className="btn-pixel btn-pixel--ghost"
                      onClick={() => {
                        setAskBasics(false);
                        setMode("tutorial");
                        onStart.tutorial();
                      }}
                    >
                      Continue
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="setup-shell-stack">
              <div className="setup-card ruleset-picker">
                <div className="ruleset-card-wrap ruleset-card-wrap--third">
                  <div className="ruleset-card ruleset-card--selected ruleset-card--static ruleset-card--reserve">
                    {/* Reserves the height of the longest name, which wraps on narrow screens. */}
                    <span className="ruleset-card-name ruleset-card-name--reserve" aria-hidden="true">
                      Hong Kong
                    </span>
                    <span className="ruleset-card-name">{rulesetName}</span>
                  </div>
                </div>
                <div className="setup-column-divider" />
                <div className="ruleset-card-wrap ruleset-card-wrap--rest">
                  <div className="ruleset-card ruleset-card--static">
                    {mode === "solo" && (
                      <span className="status-line">
                        <span className="ruleset-card-name">SOLO</span>{" "}
                        <span className="ruleset-card-name ruleset-card-hint">vs 3 bots</span>
                      </span>
                    )}
                    {mode === "online" && online.roomCode === null && (
                      <span className="status-line">
                        {inviteRoomCode ? (
                          <>
                            <span className="ruleset-card-name">ROOM {inviteRoomCode}</span>{" "}
                            <span className="ruleset-card-name ruleset-card-hint">joining…</span>
                          </>
                        ) : (
                          <>
                            <span className="ruleset-card-name">ONLINE</span>{" "}
                            <span className="ruleset-card-name ruleset-card-hint">create or join</span>
                          </>
                        )}
                      </span>
                    )}
                    {mode === "online" && online.roomCode !== null && (
                      <RoomCodeDisplay
                        roomCode={online.roomCode}
                        autoCopy={online.mySeat === online.hostSeat}
                        inline
                      />
                    )}
                  </div>
                </div>
              </div>
              {mode === "online" ? (
                <OnlineLobby
                  online={online}
                  onBack={() => setMode(null)}
                  onStartGame={onStart.online}
                  initialJoinCode={inviteRoomCode}
                  resumeEvenIfSolo={resumeOnline}
                  name={onlineName}
                  setNameChecked={setOnlineNameChecked}
                  nameError={onlineNameError}
                  setNameError={setOnlineNameError}
                  hideNameField={isMobile && !isPortrait}
                />
              ) : (
                <div className="setup-card setup-card--settings">
                  <MatchConfigFields config={soloConfig} setConfig={setSoloConfig} />
                  <div className="win-actions">
                    <button type="button" className="btn-pixel btn-pixel--ghost" onClick={() => setMode(null)}>
                      Back
                    </button>
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={onStart.solo}
                    >
                      Start game
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
  );
}
