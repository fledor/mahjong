import { type Dispatch, Fragment, type SetStateAction, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MatchConfig } from "@mahjong/protocol";
import { bestReachableWait, currentWaits, getLegalActions, lockedInFan, lockedInMcrPoints, type Seat, seatWindOf, type TileId, tilesRemaining, type WaitInfo, waitsAfterDiscard } from "@mahjong/rules-engine";
import { ActionOverlay } from "./ActionOverlay";
import { DragClone, MeldGroup, TileLabelToggleButton, TurnTimer, WindBadge } from "./BoardPieces";
import { DiscardFlash, DiscardZone } from "./DiscardZone";
import { ConfigSummaryTooltip } from "./MatchSettings";
import { RoomCodeDisplay } from "./OnlineLobby";
import { OpponentPanel, SeatLabel } from "./OpponentPanel";
import { LockedFanTooltip, MaxFanTooltip, WaitsTooltip } from "./PatternTooltip";
import { ReferenceTopicContent } from "./RuleReference";
import { Tile } from "./Tile";
import { DRAWN_GAP, FLASH_TILE_H, FLASH_TILE_W, HAND_GAP, HAND_PAD_X, HAND_PAD_Y, HAND_TILE_H, HAND_TILE_W, maxHandTiles, MOBILE_FLASH_TILE_H, MOBILE_FLASH_TILE_W, MOBILE_HAND_TILE_H, MOBILE_HAND_TILE_W } from "./boardLayout";
import { boardStatus, boardView } from "./boardView";
import { configSummaryEntries } from "./configSummary";
import { type BoardProps, useGameChrome } from "./gameChrome";
import { primaryTopic, ruleGroupTopics, TURN_ORDER_TOPIC } from "./referenceTopics";
import { RULESET_LABEL } from "./rulesets";
import { seatDisplayName, seatForSide, sideForSeat, WIND_GLYPH } from "./seats";
import { tileFace } from "./tileArt";
import { CORNER_RESERVE_WIDTH, MOBILE_HAND_MIN_SCALE, MOBILE_PORTRAIT_HAND_GAP, MOBILE_SHELL_HORIZONTAL_PADDING, SHELL_HORIZONTAL_PADDING, SHELL_VERTICAL_PADDING, useBoardScale } from "./useBoardScale";
import { captureHandPositions, type HandTilePosition, nearestHandIndex, useTileDrag } from "./useTileDrag";
import { useSelfPass } from "./useSelfPass";
import { useCornerFit } from "./useViewport";

/* The desktop and portrait board. Mobile landscape uses MobileLandscapeBoard. */
export interface TableBoardProps extends BoardProps {
  config: MatchConfig;
  /* Room status for an online game. */
  online: { realCount: number; botCount: number; roomCode: string | null } | null;
  isMobile: boolean;
  /* The start sweep is running; corner controls stay hidden until it ends. */
  sweeping: boolean;
  openReferencePanel: string | null;
  setOpenReferencePanel: Dispatch<SetStateAction<string | null>>;
}

const SEAT_LABEL_GAP = 8;
/* The felt's 3D tilt in App.css (perspective(1500px) rotateX(13deg) about its center). */
const FELT_PERSPECTIVE = 1500;
const FELT_TILT_RAD = (13 * Math.PI) / 180;

/* Portrait seat labels sit at the screen edges just past the felt edge where their melds start:
 * the top two above the felt, the right one below it. They stay clear of the header and the hand
 * box. Each seat's melds start at the visible felt corner, or just past its label where the label
 * reaches over that corner. Label positions are screen pixels; meld insets are board units. */
function layoutPortraitSeats(scale: number): void {
  const feltEl = document.querySelector<HTMLElement>(".board--compact .felt");
  const rectOf = (selector: string) => document.querySelector(selector)?.getBoundingClientRect();
  const leftBox = rectOf(".opp--compact.opp--left .opp-meld-box");
  const rightBox = rectOf(".opp--compact.opp--right .opp-meld-box");
  const topRow = rectOf(".opp--compact.opp--top .opp-meld-reserve");
  const labelOf = (side: string) => document.querySelector<HTMLElement>(`.seat-label--${side}`);
  const left = labelOf("left");
  const top = labelOf("top");
  const right = labelOf("right");
  if (!feltEl || !leftBox || !rightBox || !topRow || !left || !top || !right) return;
  // The bounding rect gives the tilted felt's visible top and bottom edges; its top edge recedes, so
  // the top corners sit inward of the rect's sides.
  const felt = feltEl.getBoundingClientRect();
  const half = feltEl.offsetWidth / 2;
  const topHalfWidth = half * (FELT_PERSPECTIVE / (FELT_PERSPECTIVE + half * Math.sin(FELT_TILT_RAD))) * scale;
  const feltTopRight = (felt.left + felt.right) / 2 + topHalfWidth;

  const minTop = (rectOf(".portrait-header-wrap")?.bottom ?? 0) + SEAT_LABEL_GAP;
  const maxBottom = (rectOf(".hand-row")?.top ?? window.innerHeight) - SEAT_LABEL_GAP;
  const style = document.documentElement.style;
  const aboveFelt = `${Math.max(minTop, felt.top - SEAT_LABEL_GAP - Math.max(left.offsetHeight, top.offsetHeight))}px`;
  style.setProperty("--seat-left-y", aboveFelt);
  style.setProperty("--seat-top-y", aboveFelt);
  style.setProperty("--seat-right-y", `${Math.min(felt.bottom + SEAT_LABEL_GAP, maxBottom - right.offsetHeight)}px`);

  // Reading the label rects applies the positions just set.
  const leftRect = left.getBoundingClientRect();
  const topRect = top.getBoundingClientRect();
  const rightRect = right.getBoundingClientRect();
  const leftStart = Math.max(felt.top, leftRect.bottom + SEAT_LABEL_GAP);
  const topStart = topRect.bottom > topRow.top ? Math.min(feltTopRight, topRect.left - SEAT_LABEL_GAP) : feltTopRight;
  const rightStart = Math.min(felt.bottom, rightRect.top - SEAT_LABEL_GAP);
  style.setProperty("--compact-left-meld-inset", `${(leftStart - leftBox.top) / scale}px`);
  style.setProperty("--compact-top-meld-inset", `${(topRow.right - topStart) / scale}px`);
  style.setProperty("--compact-right-meld-inset", `${(rightBox.bottom - rightStart) / scale}px`);
}

export function TableBoard({
  game,
  mySeat,
  dispatch,
  onDiscard,
  flash,
  lobbySeats,
  deadlineAt,
  tutorial,
  config,
  online,
  isMobile,
  sweeping,
  openReferencePanel,
  setOpenReferencePanel,
}: TableBoardProps) {
  const { showTileLabels, toggleTileLabels, muted, toggleMuted, openInfo, openLeaveConfirm, leaveGame } = useGameChrome();
  const tableRef = useRef<HTMLDivElement>(null);
  const boardWidthRef = useRef<HTMLDivElement>(null);
  const handRowRef = useRef<HTMLDivElement>(null);
  const handFooterRef = useRef<HTMLDivElement>(null);
  // Read the portrait header directly during board measurement to avoid stale React geometry.
  const portraitTopBarRef = useRef<HTMLDivElement>(null);
  // Match the fixed controls' top offset and leave a bottom buffer.
  const cornerLeftRef = useRef<HTMLDivElement>(null);
  useCornerFit(cornerLeftRef, true, 18, 18);
  const maxHand = maxHandTiles(game.ruleset);
  const handTileW = isMobile ? MOBILE_HAND_TILE_W : HAND_TILE_W;
  const handTileH = isMobile ? MOBILE_HAND_TILE_H : HAND_TILE_H;
  const { handRowTiles: portraitHandRowTiles } = useBoardScale(
    tableRef,
    true,
    isMobile
      ? { width: MOBILE_SHELL_HORIZONTAL_PADDING, height: SHELL_VERTICAL_PADDING }
      : { width: SHELL_HORIZONTAL_PADDING, height: SHELL_VERTICAL_PADDING },
    // Desktop reserves symmetric corner columns beside the board.
    { width: isMobile ? 0 : CORNER_RESERVE_WIDTH * 2, height: 0 },
    isMobile ? MOBILE_HAND_MIN_SCALE : null,
    isMobile ? handRowRef : null,
    isMobile ? handFooterRef : null,
    isMobile ? portraitTopBarRef : null,
    isMobile,
    isMobile ? boardWidthRef : null,
    MOBILE_PORTRAIT_HAND_GAP,
    maxHand,
    handTileW,
    handTileH,
    HAND_GAP,
    HAND_PAD_X,
    HAND_PAD_Y,
    DRAWN_GAP,
    isMobile ? (scale) => layoutPortraitSeats(scale) : undefined,
  );
  // Labels can change size without a refit, so place them again after every render too.
  useLayoutEffect(() => {
    if (!isMobile) return;
    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--board-scale"));
    if (scale > 0) layoutPortraitSeats(scale);
  });
  const [lockedFanHovered, setLockedFanHovered] = useState(false);
  const [maxFanHovered, setMaxFanHovered] = useState(false);
  const [settingsSummaryHovered, setSettingsSummaryHovered] = useState(false);
  // Memoized: it decomposes the hand once per candidate discard.
  const bestReachable = useMemo(
    () => bestReachableWait(game, mySeat),
    [game, mySeat],
  );
  const wenzhouWaits = useMemo(() => {
    if (game.ruleset !== "wenzhou") return [];
    const held = currentWaits(game, mySeat);
    if (held.length > 0) return [{ discard: null, waits: held }];
    return getLegalActions(game, mySeat).flatMap((action) => {
      if (action.type !== "discard") return [];
      const waits = waitsAfterDiscard(game, mySeat, action.tile);
      return waits.length > 0 ? [{ discard: action.tile, waits }] : [];
    });
  }, [game, mySeat]);
  // Match visible tiles by identity across the entire board.
  const [hoveredTile, setHoveredTile] = useState<TileId | null>(null);
  // Lift only the hovered hand slot, even when the hand contains duplicate tiles.
  const [hoverIndex, setHoverIndex] = useState(-1);
  // Suppress synthetic hover after reordering until the pointer actually moves.
  const suppressHoverRef = useRef(false);
  // Last pointer position over the hand row, to recompute hover after a reflow.
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  // Matches the .hand-tile-wrap width and margin transition in App.css.
  const HAND_REFLOW_MS = 220;
  // A re-sort slides tiles under a still cursor without firing pointer events, so track hover
  // against the DOM for the whole reflow.
  useEffect(() => {
    if (isMobile) return;
    const pos = lastPointerPosRef.current;
    if (!pos) {
      // The pointer has left the row, so nothing is hovered.
      setHoverIndex(-1);
      setHoveredTile(null);
      return;
    }
    const recompute = () => {
      const el = document.elementFromPoint(pos.x, pos.y);
      const wrap = el instanceof Element ? el.closest<HTMLElement>("[data-hand-index]") : null;
      if (wrap) {
        setHoverIndex(Number(wrap.dataset.handIndex));
        setHoveredTile(Number(wrap.dataset.tileId) as TileId);
      } else {
        setHoverIndex(-1);
        setHoveredTile(null);
      }
    };
    const start = performance.now();
    let frame: number;
    const loop = (now: number) => {
      recompute();
      if (now - start < HAND_REFLOW_MS) frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
    // Keyed on the hand's contents so it fires once per reorder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.players[mySeat]?.concealed.join(",")]);
  const [selfPassed, passSelf] = useSelfPass(game);
  const view = boardView(game, mySeat, selfPassed);
  const { human, handTiles, drawnIndex, isMyTurn, isMyDiscardTurn } = view;
  const wenzhou = game.ruleset === "wenzhou" ? game.wenzhou : null;
  const legalDiscardTiles = tutorial ? tutorial.discardable : view.legalDiscards;
  const tutorialTiles = tutorial?.tiles ?? null;
  const canCommitDiscard = (tile: TileId) => isMyDiscardTurn && (legalDiscardTiles === null || legalDiscardTiles.has(tile));
  const status = boardStatus(game, view, mySeat, lobbySeats);
  const cornerVisibility = sweeping ? " corner--hidden" : "";
  const waitsPreview: WaitInfo[] =
    isMyDiscardTurn && hoverIndex !== -1 && canCommitDiscard(handTiles[hoverIndex]!)
      ? waitsAfterDiscard(game, mySeat, handTiles[hoverIndex]!) : [];
  // Fan or MCR points already banked by declared melds, and in Hong Kong by revealed flowers.
  const lockedIn = (() => {
    const seatWind = seatWindOf(mySeat, game.dealer);
    if (game.ruleset === "hongkong") {
      const fan = lockedInFan(human.melds, human.flowers, seatWind, game.prevalentWind);
      return { total: fan.fan, title: "Fan locked in", rows: fan.entries.map((e) => ({ name: e.name, value: e.fan, tiles: e.tiles })) };
    }
    if (game.ruleset === "mcr") {
      const mcr = lockedInMcrPoints(human.melds, seatWind, game.prevalentWind);
      return { total: mcr.points, title: "Points locked in", rows: mcr.entries.map((e) => ({ name: e.name, value: e.points, tiles: e.tiles })) };
    }
    return null;
  })();
  // Reserve three portrait rows even after tiles move into exposed melds.
  const handRowTiles = isMobile ? (portraitHandRowTiles ?? Math.ceil(maxHand / 3)) : maxHand;
  // Include the two 2px borders in the row's border-box reservation.
  const handRowWidth = handTileW * handRowTiles + HAND_GAP * (handRowTiles - 1) + HAND_PAD_X * 2 + DRAWN_GAP + 4;
  // Reserve the maximum row count so exposing melds cannot resize or reposition the board.
  const handRowMaxRows = isMobile ? Math.ceil(maxHand / handRowTiles) : 1;
  const handRowMinHeight = handTileH * handRowMaxRows + HAND_GAP * (handRowMaxRows - 1) + HAND_PAD_Y * 2 + 4;
  const primary = primaryTopic(game);
  const groupTopics = ruleGroupTopics(game);
  const discardTile = (tile: TileId, origin?: { x: number; y: number }) => {
    onDiscard(tile, origin);
    setHoveredTile(null);
    setHoverIndex(-1);
    suppressHoverRef.current = true;
  };
  const handPositionsRef = useRef<HandTilePosition[]>([]);
  const dragOriginIndexRef = useRef<number | null>(null);
  const tileDrag = useTileDrag({
    onTap: (tile) => {
      if (canCommitDiscard(tile)) discardTile(tile);
    },
    onDrop: (tile, x, y) => {
      if (!canCommitDiscard(tile)) return false;
      const droppedOnValidTarget = isMobile
        ? document.elementFromPoint(x, y)?.closest(".hand-row") == null
        : document.elementFromPoint(x, y)?.closest(".felt") != null;
      if (!droppedOnValidTarget) return false;
      // DiscardFlash converts screen coordinates against its own measured target.
      discardTile(tile, { x, y });
      return true;
    },
    onDragStart: (tile, key) => {
      setHoveredTile(tile);
      // Pointer capture stops further pointerleave events, so clear the hover lift now.
      setHoverIndex((h) => (h === key ? -1 : h));
      dragOriginIndexRef.current = key;
      handPositionsRef.current = captureHandPositions();
    },
    onDragEnd: () => setHoveredTile(null),
    getHoverIndex: (x, y, prevHoverIndex) =>
      dragOriginIndexRef.current === null
        ? null
        : nearestHandIndex(handPositionsRef.current, dragOriginIndexRef.current, prevHoverIndex, handTileW + HAND_GAP, x, y),
  });
  // Touch has no hover: a tile held for a discard shows the waits that discard would leave.
  const heldTile = isMobile ? tileDrag.drag?.tile : undefined;
  const heldWaits = heldTile !== undefined && canCommitDiscard(heldTile) ? waitsAfterDiscard(game, mySeat, heldTile) : [];
  const heldTileWaits = heldWaits.length > 0 ? <WaitsTooltip waits={heldWaits} showFan={game.ruleset === "hongkong"} /> : null;

  const seatLabelId = (
    <span className="hand-label-id">
      <span className={`hand-label-name${mySeat === game.dealer ? " hand-label-name--dealer" : ""}`}>
        {seatDisplayName(mySeat, mySeat, lobbySeats)}
      </span>
      <WindBadge seat={mySeat} dealer={game.dealer} />
      {/* Desktop shows scores and flowers elsewhere; portrait has no room for either. */}
      {isMobile && <span className="hand-label-score">{game.scores[mySeat]}</span>}
    </span>
  );

  return (
    <>
      {isMobile ? (
        /* Portrait uses a top bar because a side column would overlap the narrow board. */
        <div className={`portrait-header-wrap${cornerVisibility}`} ref={portraitTopBarRef}>
          <div className="portrait-header-row">
            <div className="portrait-title-box">
              <button
                type="button"
                className="portrait-title-box-name"
                onClick={() => openLeaveConfirm()}
              >
                MAHJONG
              </button>
              <span className="portrait-title-box-meta">WALL {tilesRemaining(game)} · HAND {game.handNumber}</span>
            </div>
            {wenzhou && (
              <div className="portrait-joker-badge">
                <Tile face={tileFace(wenzhou.jokerTile)} w={18} h={25} />
              </div>
            )}
            <button
              type="button"
              className="portrait-header-info-button"
              onClick={() => openInfo()}
              aria-label="Rules & reference"
            >
              <span className="pixel-i-icon" />
            </button>
            <TileLabelToggleButton
              className="portrait-header-tile-labels-toggle"
              showTileLabels={showTileLabels}
              onToggle={toggleTileLabels}
            />
            {online && (
              <span className="portrait-top-bar-online">
                {online.realCount}P{online.botCount > 0 && ` · ${online.botCount}B`}
                {online.botCount > 0 && online.roomCode && ` · ${online.roomCode}`}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className={`corner corner--left${cornerVisibility}`} ref={cornerLeftRef}>
          <div className="brand-box">
            <button type="button" className="brand-title" onClick={() => openLeaveConfirm()}>MAHJONG</button>
            <div className="brand-rule" />
            <div className="brand-ruleset">{RULESET_LABEL[game.ruleset]}</div>
          </div>
          <div className="status-box">
            {online ? (
              <>
                <div className="brand-sub">
                  {online.realCount} PLAYER{online.realCount === 1 ? "" : "S"}
                  {online.botCount > 0 && ` · ${online.botCount} BOT${online.botCount === 1 ? "" : "S"}`}
                </div>
                {online.botCount > 0 && online.roomCode && (
                  <RoomCodeDisplay roomCode={online.roomCode} autoCopy={false} />
                )}
              </>
            ) : (
              <div className="brand-sub status-lines">
                <span>{tutorial ? "TUTORIAL" : "SOLO"}</span>
                <span className="brand-sub-copy-hint">{tutorial ? `step ${tutorial.stepIndex + 1} of ${tutorial.stepCount}` : "vs 3 bots"}</span>
              </div>
            )}
          </div>
          <div className="stat-pair">
            <div className="stat-box">
              <span className="stat-label">WALL</span>
              <span className="stat-value">{tilesRemaining(game)}</span>
            </div>
            <div className="stat-box">
              <span className="stat-label">HAND</span>
              <span className="stat-value">{game.handNumber}</span>
            </div>
          </div>
          {wenzhou && (
            <div className="joker-box">
              <span className="stat-label">JOKER</span>
              <Tile face={tileFace(wenzhou.jokerTile)} w={26} h={36} />
            </div>
          )}
          {(() => {
            const settingsEntries = configSummaryEntries(config, online !== null);
            if (settingsEntries.length === 0) return null;
            return (
              <div
                className="status-box corner-settings-box"
                onMouseEnter={() => setSettingsSummaryHovered(true)}
                onMouseLeave={() => setSettingsSummaryHovered(false)}
              >
                <span className="stat-label">SETTINGS</span>
                <span className="brand-sub corner-settings-text">
                  {settingsEntries.map((e) => e.label).join(" · ")}
                </span>
                {settingsSummaryHovered && <ConfigSummaryTooltip entries={settingsEntries} />}
              </div>
            );
          })()}
          <div className="score-box">
            {game.scores.map((pts, seatIndex) => {
              const seat = seatIndex as Seat;
              return (
                <div className="score-row" key={seat}>
                  <span className="score-id">
                    <span className={`score-name${seat === game.dealer ? " score-name--dealer" : ""}`}>
                      {seatDisplayName(seat, mySeat, lobbySeats)}
                    </span>
                    <WindBadge seat={seat} dealer={game.dealer} />
                  </span>
                  <span className={`score-pts${seat === mySeat ? " score-pts--mine" : ""}`}>{pts}</span>
                </div>
              );
            })}
          </div>
          <button type="button" className="btn-pixel btn-pixel--danger" onClick={leaveGame}>
            Leave game
          </button>
        </div>
      )}

      <div
        className={`table-scale${sweeping ? " table-scale--sweeping" : ""}`}
        ref={tableRef}
      >
      <main className={`board${isMobile ? " board--compact" : ""}`} ref={boardWidthRef}>
        <>
            <OpponentPanel side="top" game={game} mySeat={mySeat} lobbySeats={lobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} compact={isMobile} />
            <OpponentPanel side="left" game={game} mySeat={mySeat} lobbySeats={lobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} compact={isMobile} />
            <OpponentPanel side="right" game={game} mySeat={mySeat} lobbySeats={lobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} compact={isMobile} />
        </>

        <div className="felt">
          <div className="felt-inner">
            <div className="felt-frame" />
            {deadlineAt !== null && view.hasDecision && <TurnTimer deadlineAt={deadlineAt} />}
            <div className="felt-grid-outer">
              <div className="felt-grid">
                <DiscardZone
                  zone="top"
                  tiles={game.players[seatForSide("top", mySeat)]!.discards}
                  lastInPlay={game.lastDiscard?.seat === seatForSide("top", mySeat)}
                  hideLastTile={flash?.seat === seatForSide("top", mySeat) ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <DiscardZone
                  zone="left"
                  tiles={game.players[seatForSide("left", mySeat)]!.discards}
                  lastInPlay={game.lastDiscard?.seat === seatForSide("left", mySeat)}
                  hideLastTile={flash?.seat === seatForSide("left", mySeat) ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <DiscardZone
                  zone="right"
                  tiles={game.players[seatForSide("right", mySeat)]!.discards}
                  lastInPlay={game.lastDiscard?.seat === seatForSide("right", mySeat)}
                  hideLastTile={flash?.seat === seatForSide("right", mySeat) ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <DiscardZone
                  zone="bottom"
                  tiles={game.players[mySeat]!.discards}
                  lastInPlay={game.lastDiscard?.seat === mySeat}
                  hideLastTile={flash?.seat === mySeat ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <div className="prompt-box">
                  <span className="prompt-glyph">{WIND_GLYPH[game.prevalentWind]}</span>
                  <span className="prompt-text">{isMobile && status.endsWith(" TURN") ? <>{status.slice(0, -5)}<br />TURN</> : status}</span>
                </div>
                {flash && (
                  <DiscardFlash
                    key={flash.key}
                    zone={sideForSeat(flash.seat, mySeat)}
                    tile={flash.tile}
                    index={flash.index}
                    startX={flash.startX}
                    startY={flash.startY}
                    flashW={isMobile ? MOBILE_FLASH_TILE_W : FLASH_TILE_W}
                    flashH={isMobile ? MOBILE_FLASH_TILE_H : FLASH_TILE_H}
                  />
                )}
                {view.hasOptions && <ActionOverlay view={view} game={game} allowPass={!tutorial} onPassSelf={passSelf} dispatch={dispatch} />}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="hand-footer" ref={handFooterRef}>
        <div className="hand-footer-inner">
            <div className="hand-label-float">
                {!isMobile && seatLabelId}
              <MeldGroup
                melds={human.melds}
                flowers={human.flowers}
                emphasis={tutorialTiles}
                rotation={0}
                tileSize={isMobile ? { w: 22, h: 31 } : { w: 30, h: 42 }}
                stackGangs={isMobile}
                flowerCount={isMobile}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
              {!isMobile && lockedIn && lockedIn.total > 0 && (
                <span
                  className="locked-fan-badge"
                  onMouseEnter={() => setLockedFanHovered(true)}
                  onMouseLeave={() => setLockedFanHovered(false)}
                >
                  +{lockedIn.total}
                  {lockedFanHovered && <LockedFanTooltip title={lockedIn.title} rows={lockedIn.rows} />}
                </span>
              )}
            </div>
          <div
            className="hand-row"
            ref={handRowRef}
            style={{ width: handRowWidth, minHeight: isMobile ? handRowMinHeight : undefined }}
            onMouseMove={(e) => {
              suppressHoverRef.current = false;
              lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
            }}
            onMouseLeave={() => {
              // Forget the position so a later reflow cannot revive hover on a stale point.
              lastPointerPosRef.current = null;
              setHoverIndex(-1);
              setHoveredTile(null);
            }}
          >
            {!isMobile && bestReachable && (
              <span
                className="max-fan-badge"
                onMouseEnter={() => setMaxFanHovered(true)}
                onMouseLeave={() => setMaxFanHovered(false)}
              >
                {bestReachable.wait.mcr ? bestReachable.wait.mcr.selfDrawPoints
                  : bestReachable.wait.classical ? bestReachable.wait.classical.selfDrawTotal
                  : bestReachable.wait.fan === "limit" ? "LIMIT" : bestReachable.wait.fan}
                {maxFanHovered && (
                  <MaxFanTooltip discard={bestReachable.discard} wait={bestReachable.wait} handTiles={handTiles} />
                )}
              </span>
            )}
            {!isMobile && wenzhouWaits.length > 0 && (
              <span className="max-fan-badge"
                onMouseEnter={() => setMaxFanHovered(true)}
                onMouseLeave={() => setMaxFanHovered(false)}>
                READY
                {maxFanHovered && (
                  <div className="pattern-tooltip pattern-tooltip--above-center ready-tooltip">
                    {wenzhou?.rules.scoringTiers && <p className="pattern-tooltip-desc waits-tooltip-title">Tier on a discard / self-draw</p>}
                    {wenzhouWaits.map(option => (
                      <div className="ready-option" key={option.discard ?? "held"}>
                        <div className="ready-discard">
                          {option.discard === null ? "Waiting on" : <>Discard <Tile face={tileFace(option.discard)} w={22} h={30} /> →</>}
                        </div>
                        <div className="ready-waits">
                          {option.waits.map(wait => (
                            <span className="ready-wait" key={wait.tile}>
                              <Tile face={tileFace(wait.tile)} w={22} h={30} /> ×{wait.remaining}
                              {wait.wenzhou && <small className="ready-wait-tier">{wait.wenzhou.discardTier.name} / {wait.wenzhou.selfDrawTier.name}</small>}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </span>
            )}
            {/* Portrait: the seat label takes the hand's first slot, so the meld row above has the full
                width. The rows reserve one slot more than the largest hand. */}
            {isMobile && <div className="hand-seat-slot" style={{ width: handTileW, height: handTileH }}>{seatLabelId}</div>}
            {handTiles.map((tile, i) => {
              const isDrawn = i === drawnIndex;
              // Apply restrictions only during the player's discard decision.
              const canDiscardThis = legalDiscardTiles === null || legalDiscardTiles.has(tile);
              const carried = tileDrag.drag?.key === i;
              const isCollapsed = carried && tileDrag.collapsed;
              // A spacer opens before the hover target as a drop preview. It stays mounted and animates its
              // width so opening and closing are smooth.
              const isHoverTarget = !carried && tileDrag.hoverGapIndex === i;
              return (
                <Fragment key={i}>
                  <div
                    className="hand-tile-spacer"
                    style={isHoverTarget ? { width: handTileW, height: handTileH } : { width: 0, height: handTileH, marginRight: -HAND_GAP }}
                  />
                  <div
                    className={`hand-tile-wrap${hoverIndex === i ? " hand-tile-wrap--hover" : ""}${
                      isMyDiscardTurn && !canDiscardThis ? " hand-tile-wrap--disabled" : ""
                    }`}
                    data-hand-index={i}
                    data-tile-id={tile}
                    style={
                      isCollapsed
                        ? { width: 0, height: handTileH, marginRight: -HAND_GAP }
                        : isDrawn
                          ? { width: handTileW, height: handTileH, marginLeft: DRAWN_GAP }
                          : { width: handTileW, height: handTileH }
                    }
                    onPointerEnter={(e) => {
                      if (e.pointerType !== "mouse" || suppressHoverRef.current) return;
                      setHoverIndex(i);
                      setHoveredTile(tile);
                    }}
                    onPointerLeave={(e) => {
                      if (e.pointerType !== "mouse") return;
                      setHoverIndex((h) => (h === i ? -1 : h));
                      setHoveredTile(null);
                    }}
                    {...tileDrag.handlers(i, tile)}
                  >
                    {!carried && (
                      <Tile
                        face={tileFace(tile)}
                        w={handTileW}
                        h={handTileH}
                        highlight={tutorialTiles ? tutorialTiles.has(tile) : isMyTurn || hoveredTile === tile}
                        dimmed={tutorialTiles ? !tutorialTiles.has(tile) : (!canDiscardThis && !tutorial) || (hoveredTile !== null && !(isMyTurn || hoveredTile === tile))}
                      />
                    )}
                    {!carried && hoverIndex === i && waitsPreview.length > 0 && <WaitsTooltip waits={waitsPreview} showFan={game.ruleset === "hongkong"} />}
                  </div>
                </Fragment>
              );
            })}
          </div>
        </div>
      </footer>
      </div>
      {!isMobile && (
        <div className={`corner corner--right${cornerVisibility}`}>
          <div className="corner-icon-row">
            <TileLabelToggleButton
              className={`ml-icon-btn${showTileLabels ? " ml-icon-btn--active" : ""}`}
              showTileLabels={showTileLabels}
              onToggle={toggleTileLabels}
            />
            <button
              type="button"
              className={`ml-icon-btn ml-icon-btn--wide${openReferencePanel === primary.key ? " ml-icon-btn--active" : ""}`}
              onClick={() => setOpenReferencePanel((p) => (p === primary.key ? null : primary.key))}
              aria-label={`${openReferencePanel === primary.key ? "Collapse" : "Expand"} ${game.ruleset === "mcr" || game.ruleset === "classical" ? "scoring patterns" : "fan values"}`}
            >
              {game.ruleset === "mcr" || game.ruleset === "classical" ? "POINTS" : "FAN"}
            </button>
            <button
              type="button"
              className={`ml-icon-btn${openReferencePanel === "info" ? " ml-icon-btn--active" : ""}`}
              onClick={() => setOpenReferencePanel((p) => (p === "info" ? null : "info"))}
              aria-label={openReferencePanel === "info" ? "Collapse rules & reference" : "Expand rules & reference"}
            >
              <span className="pixel-i-icon" />
            </button>
            <button
              type="button"
              className={`ml-icon-btn ml-icon-btn--wide${muted ? " ml-icon-btn--active" : ""}`}
              onClick={toggleMuted}
              aria-pressed={muted}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? "MUTED" : "SOUND"}
            </button>
          </div>
          {openReferencePanel === primary.key && (
            <div className="rules-box">
              <ReferenceTopicContent topic={primary.key} game={game} isMobile={isMobile} />
            </div>
          )}
          {openReferencePanel === "info" && (
            <div className="rules-box">
              {groupTopics.map((topic) => (
                <Fragment key={topic.key}>
                  <div className="rules-title">{topic.title}</div>
                  <ReferenceTopicContent topic={topic.key} game={game} isMobile={isMobile} />
                  <div className="rules-divider" />
                </Fragment>
              ))}
              <div className="rules-title">{TURN_ORDER_TOPIC.title}</div>
              <ReferenceTopicContent topic={TURN_ORDER_TOPIC.key} game={game} isMobile={isMobile} />
            </div>
          )}
        </div>
      )}
      {isMobile && (
        /* Portrait seat labels live outside the scaled board; layoutPortraitSeats places them. */
        <div className={`seat-labels${cornerVisibility}`}>
          {(["left", "top", "right"] as const).map((side) => (
            <SeatLabel
              key={side}
              seat={seatForSide(side, mySeat)}
              game={game}
              mySeat={mySeat}
              lobbySeats={lobbySeats}
              portrait
              className={`seat-label seat-label--${side}`}
            />
          ))}
        </div>
      )}
      <DragClone drag={tileDrag.drag} attach={tileDrag.attachClone} tooltip={heldTileWaits} />
    </>
  );
}
