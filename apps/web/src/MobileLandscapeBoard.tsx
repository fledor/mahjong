import { Fragment, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  currentHandFan,
  prospectiveMcrScore,
  currentlyOfferedClaims,
  getLegalActions,
  type Action,
  type GameState,
  type Seat,
  type TileId,
} from "@mahjong/rules-engine";
import type { LobbySeat } from "@mahjong/protocol";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { seatLabel } from "./seatLabel";
import { orderHand } from "./handUtils";
import { captureHandPositions, nearestHandIndex, useTileDrag, type HandTilePosition } from "./useTileDrag";
import { discardLocalSize, discardTilePosition, ROTATION, type DiscardGeometry } from "./boardMath";
import {
  DiscardFlash,
  MeldGroup,
  Rotated,
  TileLabelToggleButton,
  TurnTimer,
  WindBadge,
  concealedCount,
  gangActionTiles,
  seatDisplayName,
  seatForSide,
  sideForSeat,
  turnAnnouncement,
} from "./App";

const CARD_W = 932;
const CARD_H = 430;

const HAND_GAP = 4;
const DRAWN_GAP = 14;

const ZONE_GEOMETRY: DiscardGeometry = { tileW: 18, tileH: 24, gap: 2 };
const ZONE_LOCAL = discardLocalSize(ZONE_GEOMETRY);

const MELD_TILE = { w: 20, h: 26 };
const YOU_MELD_TILE = { w: 21, h: 29 };
const CLAIM_TILE = { w: 24, h: 33 };

function useCardScale() {
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const s = Math.min(1, (vw - 24) / CARD_W, (vh - 24) / CARD_H);
      setScale(s);
      document.documentElement.style.setProperty("--board-scale", String(s));
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return scale;
}

function ZoneSlots({ tiles, hideLastTile, lastInPlay }: { tiles: TileId[]; hideLastTile: TileId | null; lastInPlay: boolean }) {
  return (
    <div style={{ position: "relative", width: ZONE_LOCAL.w, height: ZONE_LOCAL.h }}>
      {tiles.map((tile, i) => {
        if (i === tiles.length - 1 && tile === hideLastTile) return null;
        const { x, y } = discardTilePosition(i, ZONE_GEOMETRY);
        return (
          <Tile
            face={tileFace(tile)}
            w={ZONE_GEOMETRY.tileW}
            h={ZONE_GEOMETRY.tileH}
            key={i}
            style={{ position: "absolute", left: x, top: y }}
            highlight={lastInPlay && i === tiles.length - 1}
          />
        );
      })}
    </div>
  );
}

function OppCard({
  seat,
  game,
  mySeat,
  lobbySeats,
}: {
  seat: Seat;
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
}) {
  const player = game.players[seat]!;
  const isTurn = (game.phase === "draw" || game.phase === "discard") && game.current === seat;
  const count = concealedCount(player);
  return (
    <div className={`ml-opp-card${isTurn ? " ml-opp-card--active" : ""}`}>
      <div className="ml-opp-row">
        <WindBadge seat={seat} dealer={game.dealer} />
        <span className={`ml-opp-name${seat === game.dealer ? " ml-opp-name--dealer" : ""}`}>
          {seatDisplayName(seat, mySeat, lobbySeats)}
        </span>
        <span className="ml-opp-spacer" />
        <span className="ml-opp-disc">DISC {player.discards.length}</span>
        <span className="ml-opp-score">{formatScore(game.scores[seat]!)}</span>
      </div>
      <div className="ml-opp-backs">
        {Array.from({ length: count }, (_, i) => (
          <div className="ml-opp-back-tile" key={i} />
        ))}
        <span className="ml-opp-backs-count">{count}</span>
      </div>
      <MeldGroup
        melds={player.melds.map(meld => !meld.exposed ? { ...meld, hidden: true } : meld)}
        flowers={player.flowers}
        rotation={0}
        tileSize={MELD_TILE}
        hoveredTile={null}
        setHoveredTile={() => {}}
      />
    </div>
  );
}

function formatScore(pts: number): string {
  return pts > 0 ? `+${pts}` : String(pts);
}

export interface MobileLandscapeBoardProps {
  game: GameState;
  mySeat: Seat;
  dispatch: (action: Action) => void;
  onlineLobbySeats?: (LobbySeat | null)[];
  showTileLabels: boolean;
  onToggleTileLabels: () => void;
  onOpenInfo: () => void;
  onOpenLeaveConfirm: () => void;
  fullscreenSupported: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  muted: boolean;
  onToggleMuted: () => void;
  deadlineAt: number | null;
  tutorial?: { tiles: ReadonlySet<TileId> | null; discardable: ReadonlySet<TileId> | null };
}

export function MobileLandscapeBoard({
  game,
  mySeat,
  dispatch,
  onlineLobbySeats,
  showTileLabels,
  onToggleTileLabels,
  onOpenInfo,
  onOpenLeaveConfirm,
  fullscreenSupported,
  isFullscreen,
  onToggleFullscreen,
  muted,
  onToggleMuted,
  deadlineAt,
  tutorial,
}: MobileLandscapeBoardProps) {
  const scale = useCardScale();
  const wenzhou = game.ruleset === "wenzhou";

  const human = game.players[mySeat]!;
  const justDrawnTile =
    game.phase === "discard" && game.current === mySeat && game.allowSelfDrawWin ? game.lastDraw : null;
  const { tiles: handTiles, drawnIndex } = orderHand(human.concealed, justDrawnTile);

  const myOfferedClaim =
    game.phase === "claim" ? currentlyOfferedClaims(game.openClaims).find((c) => c.seat === mySeat) : undefined;
  const myClaim = myOfferedClaim !== undefined;
  const isMyFlowerTurn = game.phase === "flower" && game.current === mySeat;
  const isMyDiscardTurn = game.phase === "discard" && game.current === mySeat;
  const isMyTurn = game.current === mySeat && (game.phase === "discard" || game.phase === "draw");
  const isMyMaidiTurn = game.phase === "maidi" && game.maidiActive === null && mySeat === game.dealer;
  const isMyDingdiTurn = game.phase === "maidi" && game.maidiActive === true && game.dingdiPending.includes(mySeat);
  const showTurnTimer = deadlineAt !== null && (isMyFlowerTurn || isMyDiscardTurn || myClaim || isMyMaidiTurn || isMyDingdiTurn);

  const legalActions =
    isMyFlowerTurn || isMyDiscardTurn || myClaim || isMyMaidiTurn || isMyDingdiTurn ? getLegalActions(game, mySeat) : [];
  const flowerActions = isMyFlowerTurn ? legalActions : [];
  const canMaidi = isMyMaidiTurn && legalActions.some((a) => a.type === "maidi");
  const canDingdi = isMyDingdiTurn && legalActions.some((a) => a.type === "dingdi");
  const canZimo = isMyDiscardTurn && legalActions.some((a) => a.type === "zimo");
  const mcrCurrentScore = game.ruleset === "mcr" && isMyDiscardTurn && game.allowSelfDrawWin ? prospectiveMcrScore(game, mySeat, human, true, game.lastDraw) : null;
  const unqualifiedPoints = mcrCurrentScore && !mcrCurrentScore.canWin ? mcrCurrentScore.qualifyingPoints : null;
  const zimoFan = canZimo ? game.ruleset === "mcr" ? mcrCurrentScore?.qualifyingPoints ?? null : currentHandFan(game, mySeat, true) : null;
  const canFlowerWin = isMyDiscardTurn && legalActions.some((a) => a.type === "flower-win");
  const gangActions = isMyDiscardTurn ? legalActions.filter((a) => a.type === "gang") : [];
  const gangTiles = gangActions.map((a) => (a.type === "gang" ? gangActionTiles(a, human, game) : []));
  const claimActions = myClaim ? legalActions.filter((a) => a.type === "claim") : [];
  const passAction = myClaim && !tutorial ? legalActions.find((a) => a.type === "pass") : undefined;
  const claimType = myOfferedClaim?.type;
  const claimButtonLabel =
    claimType === "hu"
      ? game.pendingGang
        ? "ROB GANG"
        : "WIN"
      : claimType === "peng"
        ? "PENG"
        : claimType === "gang"
          ? "GANG"
          : "CHI";
  const legalDiscardTiles = !isMyDiscardTurn
    ? null
    : tutorial
      ? tutorial.discardable
      : new Set(legalActions.filter((a) => a.type === "discard").map((a) => a.tile));
  const canCommitDiscard = (tile: TileId) =>
    isMyDiscardTurn && (legalDiscardTiles === null || legalDiscardTiles.has(tile));

  const optionCount =
    flowerActions.length +
    gangActions.length +
    claimActions.length +
    (myClaim && claimType === "hu" ? 1 : 0) +
    (canZimo ? 1 : 0) +
    (canFlowerWin ? 1 : 0) +
    (canMaidi ? 1 : 0) +
    (canDingdi ? 1 : 0);
  const claimPanelActive = optionCount > 0;

  const [hoveredTile, setHoveredTile] = useState<TileId | null>(null);
  const pendingFlashOriginRef = useRef<{ x: number; y: number } | null>(null);
  const [flash, setFlash] = useState<{
    seat: Seat;
    tile: TileId;
    key: number;
    index: number;
    startX?: number;
    startY?: number;
  } | null>(null);
  const prevDiscardsRef = useRef(game.discards);
  useEffect(() => {
    if (game.discards > prevDiscardsRef.current && game.lastDiscard) {
      const { seat, tile } = game.lastDiscard;
      const index = game.players[seat]!.discards.length - 1;
      const origin = seat === mySeat ? pendingFlashOriginRef.current : null;
      pendingFlashOriginRef.current = null;
      setFlash({ seat, tile, key: game.discards, index, startX: origin?.x, startY: origin?.y });
    }
    prevDiscardsRef.current = game.discards;
  }, [game.discards, game.lastDiscard, game.players, mySeat]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 700);
    return () => clearTimeout(timer);
  }, [flash]);
  const flashLive = flash !== null && game.players[flash.seat]!.discards.length > flash.index;

  const discardTile = (tile: TileId, origin?: { x: number; y: number }) => {
    pendingFlashOriginRef.current = origin ?? null;
    dispatch({ type: "discard", tile });
    setHoveredTile(null);
  };

  const handPositionsRef = useRef<HandTilePosition[]>([]);
  const dragOriginIndexRef = useRef<number | null>(null);
  const tileDrag = useTileDrag({
    onTap: (tile) => {
      if (canCommitDiscard(tile)) discardTile(tile);
    },
    onDrop: (tile, x, y) => {
      if (!canCommitDiscard(tile)) return false;
      if (document.elementFromPoint(x, y)?.closest(".ml-hand-row") != null) return false;
      discardTile(tile, { x, y });
      return true;
    },
    onDragStart: (tile, key) => {
      setHoveredTile(tile);
      dragOriginIndexRef.current = key;
      handPositionsRef.current = captureHandPositions();
    },
    onDragEnd: () => setHoveredTile(null),
    getHoverIndex: (x, y, prevHoverIndex) =>
      dragOriginIndexRef.current === null
        ? null
        : nearestHandIndex(
            handPositionsRef.current,
            dragOriginIndexRef.current,
            prevHoverIndex,
            (wenzhou ? 48 : 60) + HAND_GAP,
            x,
            y,
          ),
  });

  let banner: string;
  if (game.phase === "won") banner = "HAND OVER";
  else if (game.phase === "draw-game") banner = "DRAW GAME — WALL EXHAUSTED";
  else if (game.phase === "maidi") {
    banner =
      game.maidiActive === null
        ? `${seatLabel(game.dealer, game.dealer).toUpperCase()} MAIDI? — RAISE OR SKIP`
        : "DINGDI? — COUNTER OR SKIP";
  } else if (myClaim) {
    banner = `${seatLabel(game.lastDiscard!.seat, game.dealer).toUpperCase()} DISCARDED — CLAIM OR PASS`;
  } else if (game.phase === "claim") banner = turnAnnouncement(game.lastDiscard!.seat, mySeat, onlineLobbySeats);
  else if (isMyDiscardTurn) banner = `YOUR TURN — TAP A TILE TO DISCARD · ${concealedCount(human)} CONCEALED`;
  else banner = turnAnnouncement(game.current, mySeat, onlineLobbySeats);

  let shortStatus: string;
  if (game.phase === "won") shortStatus = "HAND OVER";
  else if (game.phase === "draw-game") shortStatus = "DRAW GAME";
  else if (game.phase === "maidi") shortStatus = game.maidiActive === null ? "MAIDI?" : "DINGDI?";
  else if (myClaim) shortStatus = "CLAIM?";
  else if (game.phase === "claim") shortStatus = turnAnnouncement(game.lastDiscard!.seat, mySeat, onlineLobbySeats);
  else if (isMyDiscardTurn) shortStatus = "DISCARD?";
  else shortStatus = turnAnnouncement(game.current, mySeat, onlineLobbySeats);

  const handTileW = wenzhou ? 48 : 60;
  const handTileH = wenzhou ? 66 : 82;

  // Turn order relative to the viewer, not spatial side — matches the design's left-column stack.
  const orderedOppSeats: Seat[] = [1, 2, 3].map((offset) => ((mySeat + offset) % 4) as Seat);

  return (
    <div className="ml-viewport">
      <div className="ml-scale" style={{ transform: `scale(${scale})` }}>
        <div className="ml-card">
          <div className="ml-header">
            <div className="ml-header-box ml-header-brand">
              <button type="button" className="ml-brand-name" onClick={onOpenLeaveConfirm}>
                MAHJONG
              </button>
              <span className="ml-header-divider" />
              <span className="ml-header-ruleset">{wenzhou ? "WENZHOU" : game.ruleset === "mcr" ? "MCR" : "HONG KONG"}</span>
            </div>
            <div className="ml-header-box ml-header-stats">
              <span className="ml-stat">
                <span className="ml-stat-label">WALL</span>
                <span className="ml-stat-value">{game.wall.length - game.wallIndex}</span>
              </span>
              <span className="ml-header-divider" />
              <span className="ml-stat">
                <span className="ml-stat-label">RND</span>
                <span className="ml-stat-value">{game.roundNumber}</span>
              </span>
              <span className="ml-header-divider" />
              <span className="ml-stat">
                <span className="ml-stat-label">WIND</span>
                <span className="ml-wind-glyph">{WIND_GLYPH_ML[game.prevalentWind]}</span>
              </span>
            </div>
            {wenzhou && game.jokerTile !== null && (
              <div className="ml-header-box ml-header-joker">
                <span className="ml-stat-label">JOKER</span>
                <Tile face={tileFace(game.jokerTile)} w={17} h={23} />
              </div>
            )}
            <div className="ml-header-box ml-header-banner">
              <span className="ml-banner-dot" />
              <span className="ml-banner-text">{banner}</span>
            </div>
            <div className="ml-header-icons">
              <TileLabelToggleButton
                className={`ml-icon-btn${showTileLabels ? " ml-icon-btn--active" : ""}`}
                showTileLabels={showTileLabels}
                onToggle={onToggleTileLabels}
              />
              <button type="button" className="ml-icon-btn" onClick={onOpenInfo} aria-label="Rules & reference">
                <span className="pixel-i-icon" />
              </button>
              <button
                type="button"
                className={`ml-icon-btn ml-icon-btn--wide${muted ? "" : " ml-icon-btn--active"}`}
                onClick={onToggleMuted}
                aria-pressed={!muted}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? "MUTED" : "SOUND"}
              </button>
              {fullscreenSupported && (
                <button
                  type="button"
                  className={`ml-icon-btn${isFullscreen ? " ml-icon-btn--active" : ""}`}
                  onClick={onToggleFullscreen}
                  data-fullscreen-toggle
                  aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
                >
                  <span className="pixel-rotate-icon" />
                </button>
              )}
            </div>
          </div>

          <div className="ml-body">
            <div className="ml-opp-col">
              {orderedOppSeats.map((seat) => (
                <OppCard key={seat} seat={seat} game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} />
              ))}
            </div>

            <div className="ml-felt">
              <div className="ml-zone ml-zone--top">
                <Rotated width={ZONE_LOCAL.w} height={ZONE_LOCAL.h} rotation={ROTATION.top}>
                  <ZoneSlots
                    tiles={game.players[seatForSide("top", mySeat)]!.discards}
                    hideLastTile={flash?.seat === seatForSide("top", mySeat) ? flash.tile : null}
                    lastInPlay={game.lastDiscard?.seat === seatForSide("top", mySeat)}
                  />
                </Rotated>
              </div>
              <div className="ml-zone ml-zone--left">
                <Rotated width={ZONE_LOCAL.w} height={ZONE_LOCAL.h} rotation={ROTATION.left}>
                  <ZoneSlots
                    tiles={game.players[seatForSide("left", mySeat)]!.discards}
                    hideLastTile={flash?.seat === seatForSide("left", mySeat) ? flash.tile : null}
                    lastInPlay={game.lastDiscard?.seat === seatForSide("left", mySeat)}
                  />
                </Rotated>
              </div>
              <div className="ml-zone ml-zone--right">
                <Rotated width={ZONE_LOCAL.w} height={ZONE_LOCAL.h} rotation={ROTATION.right}>
                  <ZoneSlots
                    tiles={game.players[seatForSide("right", mySeat)]!.discards}
                    hideLastTile={flash?.seat === seatForSide("right", mySeat) ? flash.tile : null}
                    lastInPlay={game.lastDiscard?.seat === seatForSide("right", mySeat)}
                  />
                </Rotated>
              </div>
              <div className="ml-zone ml-zone--bottom">
                <Rotated width={ZONE_LOCAL.w} height={ZONE_LOCAL.h} rotation={ROTATION.bottom}>
                  <ZoneSlots
                    tiles={game.players[mySeat]!.discards}
                    hideLastTile={flash?.seat === mySeat ? flash.tile : null}
                    lastInPlay={game.lastDiscard?.seat === mySeat}
                  />
                </Rotated>
              </div>

              <div className="ml-felt-center">
                <span className="ml-felt-wind-glyph">{WIND_GLYPH_ML[game.prevalentWind]}</span>
                <span className="ml-felt-status">{shortStatus.endsWith(" TURN") ? <>{shortStatus.slice(0, -5)}<br />TURN</> : shortStatus}</span>
              </div>
              {showTurnTimer && <TurnTimer deadlineAt={deadlineAt!} />}

              {flashLive && (
                <DiscardFlash
                  key={flash!.key}
                  zone={sideForSeat(flash!.seat, mySeat)}
                  tile={flash!.tile}
                  index={flash!.index}
                  geometry={ZONE_GEOMETRY}
                  startX={flash!.startX}
                  startY={flash!.startY}
                  flashW={44}
                  flashH={60}
                  anchorClassName={`ml-zone ml-zone--${sideForSeat(flash!.seat, mySeat)}`}
                />
              )}
            </div>

            <div className="ml-you-col">
              <div className="ml-you-card">
                <div className="ml-opp-row">
                  <WindBadge seat={mySeat} dealer={game.dealer} />
                  <span className="ml-you-name">YOU · {seatLabel(mySeat, game.dealer).toUpperCase()}</span>
                  <span className="ml-opp-spacer" />
                  <span className="ml-opp-disc">DISC {human.discards.length}</span>
                  <span className="ml-opp-score">{formatScore(game.scores[mySeat]!)}</span>
                </div>
                <div className="ml-you-melds-row">
                  <span className="ml-stat-label">MELDS</span>
                  <MeldGroup
                    melds={human.melds}
                    flowers={human.flowers}
                    rotation={0}
                    tileSize={YOU_MELD_TILE}
                    hoveredTile={hoveredTile}
                    setHoveredTile={setHoveredTile}
                    emphasis={tutorial?.tiles}
                  />
                  <span className="ml-opp-spacer" />
                  <span className="ml-opp-disc">{concealedCount(human)} CONCEALED</span>
                </div>
              </div>

              <div className="ml-claim-card">
                <div className="ml-claim-header">
                  <span className="ml-stat-label">CLAIM</span>
                  <span className="ml-opp-spacer" />
                  <span className="ml-claim-status">
                    {claimPanelActive ? `${optionCount} OPTION${optionCount === 1 ? "" : "S"}` : "NONE AVAILABLE"}
                  </span>
                </div>
                {unqualifiedPoints !== null && <p className="mcr-qualification">{unqualifiedPoints}/8 points. Discard to improve.</p>}
                {claimPanelActive ? (
                  <div className="ml-claim-options">
                    {isMyFlowerTurn && game.pendingFlower != null && <Tile face={tileFace(game.pendingFlower)} w={CLAIM_TILE.w} h={CLAIM_TILE.h} highlight />}
                    {flowerActions.map(action => <button type="button" className="ml-claim-btn" key={action.type} onClick={() => dispatch(action)}>{action.type === "replace-flower" ? "REPLACE" : "DISCARD"}</button>)}
                    {canMaidi && (
                      <>
                        <button type="button" className="ml-claim-btn" onClick={() => dispatch({ type: "maidi" })}>
                          MAIDI
                        </button>
                        <button
                          type="button"
                          className="ml-claim-btn ml-claim-btn--ghost"
                          onClick={() => dispatch({ type: "skip-maidi" })}
                        >
                          SKIP
                        </button>
                      </>
                    )}
                    {canDingdi && (
                      <>
                        <button type="button" className="ml-claim-btn" onClick={() => dispatch({ type: "dingdi" })}>
                          DINGDI
                        </button>
                        <button
                          type="button"
                          className="ml-claim-btn ml-claim-btn--ghost"
                          onClick={() => dispatch({ type: "skip-dingdi" })}
                        >
                          SKIP
                        </button>
                      </>
                    )}
                    {canZimo && (
                      <button type="button" className="ml-claim-btn" onClick={() => dispatch({ type: "zimo" })}>
                        ZIMO{zimoFan !== null ? ` (${zimoFan === "limit" ? "LIMIT" : zimoFan})` : ""}
                      </button>
                    )}
                    {canFlowerWin && (
                      <button type="button" className="ml-claim-btn" onClick={() => dispatch({ type: "flower-win" })}>
                        FLOWER WIN
                      </button>
                    )}
                    {gangActions.map((action, i) =>
                      action.type === "gang" ? (
                        <button type="button" className="ml-claim-option" key={i} onClick={() => dispatch(action)}>
                          <span className="ml-claim-option-label">{action.added ? "+GANG" : "GANG"}</span>
                          {(gangTiles[i] ?? [action.tile, action.tile, action.tile, action.tile]).map((tile, j) => (
                            <Tile face={tileFace(tile)} w={CLAIM_TILE.w} h={CLAIM_TILE.h} key={j} />
                          ))}
                        </button>
                      ) : null,
                    )}
                    {myClaim && claimType === "hu" && (
                      <button
                        type="button"
                        className="ml-claim-option"
                        onClick={() => claimActions[0] && dispatch(claimActions[0])}
                      >
                        <span className="ml-claim-option-label">{claimButtonLabel}</span>
                        {game.lastDiscard && <Tile face={tileFace(game.lastDiscard.tile)} w={CLAIM_TILE.w} h={CLAIM_TILE.h} highlight />}
                      </button>
                    )}
                    {myClaim &&
                      claimType !== "hu" &&
                      claimActions.map((action, i) =>
                        action.type === "claim" ? (
                          <button type="button" className="ml-claim-option" key={i} onClick={() => dispatch(action)}>
                            <span className="ml-claim-option-label">{claimType === "gang" && action.meld.length === 3 ? "PENG" : claimButtonLabel}</span>
                            {action.meld.map((tile, j) => (
                              <Tile face={tileFace(tile)} w={CLAIM_TILE.w} h={CLAIM_TILE.h} key={j}
                                highlight={game.lastDiscard !== null && j === action.meld.indexOf(game.lastDiscard.tile)} />
                            ))}
                          </button>
                        ) : null,
                      )}
                    {myClaim && passAction && (
                      <button type="button" className="ml-claim-pass" onClick={() => dispatch(passAction)}>
                        PASS
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="ml-claim-placeholder">SPACE RESERVED FOR CLAIM OPTIONS + PASS</div>
                )}
              </div>
            </div>
          </div>

          <div className="ml-hand-row">
            {handTiles.map((tile, i) => {
              const isDrawn = i === drawnIndex;
              const canDiscardThis = legalDiscardTiles === null || legalDiscardTiles.has(tile);
              const carried = tileDrag.drag?.key === i;
              const isCollapsed = carried && tileDrag.collapsed;
              const isHoverTarget = !carried && tileDrag.hoverGapIndex === i;
              return (
                <Fragment key={i}>
                  <div
                    className="hand-tile-spacer"
                    style={isHoverTarget ? { width: handTileW, height: handTileH } : { width: 0, height: handTileH, marginRight: -HAND_GAP }}
                  />
                  <div
                    className="hand-tile-wrap"
                    data-hand-index={i}
                    data-tile-id={tile}
                    style={
                      isCollapsed
                        ? { width: 0, height: handTileH, marginRight: -HAND_GAP }
                        : isDrawn
                          ? { width: handTileW, height: handTileH, marginLeft: DRAWN_GAP }
                          : { width: handTileW, height: handTileH }
                    }
                    {...tileDrag.handlers(i, tile)}
                  >
                    {!carried && (
                      <Tile
                        face={tileFace(tile)}
                        w={handTileW}
                        h={handTileH}
                        highlight={tutorial?.tiles ? tutorial.tiles.has(tile) : isDrawn || isMyTurn || hoveredTile === tile}
                        dimmed={
                          tutorial?.tiles
                            ? !tutorial.tiles.has(tile)
                            : (!canDiscardThis && !tutorial) || (hoveredTile !== null && !(isMyTurn || hoveredTile === tile))
                        }
                        style={isDrawn ? { transform: "translateY(-6px)" } : undefined}
                      />
                    )}
                  </div>
                </Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {tileDrag.drag &&
        createPortal(
          <div
            ref={tileDrag.cloneRef}
            style={{
              position: "fixed",
              left: 0,
              top: 0,
              width: tileDrag.drag.w,
              height: tileDrag.drag.h,
              pointerEvents: "none",
              zIndex: 1000,
            }}
          >
            <Tile face={tileFace(tileDrag.drag.tile)} w={tileDrag.drag.w} h={tileDrag.drag.h} highlight />
          </div>,
          document.body,
        )}
    </div>
  );
}

const WIND_GLYPH_ML: Record<string, string> = { dong: "東", nan: "南", xi: "西", bei: "北" };
