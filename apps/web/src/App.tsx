import { MahjongSlots } from "./MahjongSlots";
import { titleClickWindow } from "./slotMachine";
import { mcrPatternInfo } from "./mcrReferenceData";
import { McrReference } from "./McrReference";
import { winningPatternIndices } from "./winningPattern";
import { AboutOverlay, ConfirmLeaveOverlay, RotateFullscreenOverlay, InfoOverlay } from "./Overlays";
import { AmbientTileLayer } from "./AmbientTileLayer";
import { isMuted, playClickSound, playDiscardSound, setMuted } from "./sound";
import { WinningPatternTooltip, PatternTooltip, InlinePatternDetail, WaitsTooltip, LockedFanTooltip, MaxFanTooltip } from "./PatternTooltip";
import {
  FAN_VALUES_SORTED,
  LIMIT_HANDS,
  CAISHEN_TILE,
  PATTERN_INFO,
  SETTING_INFO,
  WENZHOU_RULE_ROWS_LEFT,
  WENZHOU_RULE_ROWS_RIGHT,
  WENZHOU_RULE_ROWS,
  WENZHOU_RULE_GROUPS,
  type PatternInfo,
} from "./referenceData";
import {
  useCornerFit,
  useFitScale,
  useIsMobile,
  usePortraitLayout,
  useFullscreen,
  useOrientationLock,
} from "./useViewport";
import {
  SHELL_VERTICAL_PADDING,
  SHELL_HORIZONTAL_PADDING,
  MOBILE_SHELL_HORIZONTAL_PADDING,
  CORNER_RESERVE_WIDTH,
  MOBILE_CORNER_RESERVE_WIDTH,
  MOBILE_LANDSCAPE_RIGHT_RESERVE_WIDTH,
  MOBILE_LANDSCAPE_LEFT_GAP,
  MOBILE_LANDSCAPE_HAND_RIGHT_RESERVE_WIDTH,
  MOBILE_HAND_MIN_SCALE,
  MOBILE_LANDSCAPE_HAND_MIN_SCALE,
  MOBILE_LANDSCAPE_HAND_GAP,
  MOBILE_PORTRAIT_HAND_GAP,
  useBoardScale,
} from "./useBoardScale";
import {
  bestReachableFan,
  CANONICAL_WENZHOU_RULES,
  currentHandFan,
  currentWaits,
  currentlyOfferedClaims,
  fullHandCounts,
  getLegalActions,
  lockedInFan,
  nextHandConfig,
  scoreWinner,
  scoreMcrWinner,
  prospectiveMcrScore,
  seatWindOf,
  settleScore,
  SIMPLIFIED_WENZHOU_RULES,
  spendForIdentity,
  tilesRemaining,
  waitsAfterDiscard,
  type Action,
  type ClaimType,
  type GameState,
  type MeldedSet,
  type PlayerState,
  type Ruleset,
  type Seat,
  type TileId,
  type WaitInfo,
  type WenzhouRules,
  type WindName,
} from "@mahjong/rules-engine";
import { normalizeMatchConfig, DEFAULT_MATCH_CONFIG, type LobbySeat, type MatchConfig } from "@mahjong/protocol";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { HUMAN_SEAT, loadStoredSolo, useGame } from "./useGame";
import { hasStoredOnlineSession, useMultiplayerGame } from "./useMultiplayerGame";
import { useTutorial } from "./useTutorial";
import { TutorialCoach, type TutorialPlacement } from "./TutorialCoach";
import { isGameActionStep, type TutorialLayout } from "./tutorial";
import { Tile } from "./Tile";
import { TileLabelContext } from "./TileLabelContext";
import { tileFace } from "./tileArt";
import {
  DEFAULT_DISCARD_GEOMETRY,
  DISCARD_LOCAL_H,
  DISCARD_LOCAL_W,
  DISCARD_TILE_H,
  DISCARD_TILE_W,
  discardLocalSize,
  discardTilePosition,
  ROTATION,
  type DiscardGeometry,
  type Side,
} from "./boardMath";
import { orderHand, tilesFromCounts } from "./handUtils";
import { seatLabel } from "./seatLabel";
import { captureHandPositions, nearestHandIndex, useTileDrag, type HandTilePosition } from "./useTileDrag";
import { MobileLandscapeBoard } from "./MobileLandscapeBoard";
import "./App.css";

/* Seat positions are relative to the viewer, including in multiplayer. */
const SIDE_BY_OFFSET: readonly Side[] = ["bottom", "right", "top", "left"];

export function seatForSide(side: Side, mySeat: Seat): Seat {
  return (((SIDE_BY_OFFSET.indexOf(side) + mySeat) % 4) as Seat);
}

export function sideForSeat(seat: Seat, mySeat: Seat): Side {
  return SIDE_BY_OFFSET[(seat - mySeat + 4) % 4]!;
}

/* Use the shortest signed rotation so the right-side flash turns -90 degrees instead of 270. */
const FLASH_ROTATION: Record<Side, number> = { bottom: 0, top: 180, left: 90, right: -90 };

export const WIND_GLYPH: Record<WindName, string> = { dong: "東", nan: "南", xi: "西", bei: "北" };

const WIND_PINYIN: Record<WindName, string> = { dong: "DONG", nan: "NAN", xi: "XI", bei: "BEI" };

const WIND_ENGLISH: Record<WindName, string> = { dong: "EAST", nan: "SOUTH", xi: "WEST", bei: "NORTH" };

export function seatDisplayName(seat: Seat, mySeat: Seat, lobbySeats?: (LobbySeat | null)[]): string {
  if (seat === mySeat) return lobbySeats?.[seat]?.name?.toUpperCase() ?? "YOU";
  const real = lobbySeats?.[seat]?.name;
  if (real) return real.toUpperCase();
  return `BOT ${seat + 1}`;
}

export function turnAnnouncement(seat: Seat, mySeat: Seat, lobbySeats?: (LobbySeat | null)[]): string {
  if (seat === mySeat) return "YOUR TURN";
  return `${seatDisplayName(seat, mySeat, lobbySeats).toUpperCase()}'S TURN`;
}

/* Reserve the maximum hand size, including a draw, so live tile counts cannot resize the board. */
function maxHandTiles(ruleset: Ruleset): number {
  return ruleset === "wenzhou" ? 17 : 14;
}
const HAND_TILE_W = 56;
const HAND_TILE_H = 78;
/* Larger natural tiles preserve legibility after mobile scaling. */
const MOBILE_HAND_TILE_W = 65;
const MOBILE_HAND_TILE_H = 90;
const MOBILE_LANDSCAPE_HAND_TILE_W = 90;
const MOBILE_LANDSCAPE_HAND_TILE_H = 125;

const HAND_GAP = 5;
const HAND_PAD_X = 18;
const HAND_PAD_Y = 14;
/* Reserve the drawn-tile gap even before a tile is drawn to keep the row width stable. */
const DRAWN_GAP = 10;

const PLAYER_MELD_TILE_W = 36;
const PLAYER_MELD_TILE_H = 49;

const FLASH_TILE_W = 72;
const FLASH_TILE_H = 98;
/* Compensate for the smaller board scale on mobile. */
const MOBILE_FLASH_TILE_W = 100;
const MOBILE_FLASH_TILE_H = 136;
const MOBILE_LANDSCAPE_FLASH_TILE_W = 108;
const MOBILE_LANDSCAPE_FLASH_TILE_H = 147;
const FLASH_DURATION_MS = 700;
const DISCARD_SOUND_DELAY_MS = 460;

// Reserve full hands and meld capacity so exposing a meld cannot move the surrounding board.

/* The Latin label icon uses a pixel grid so its shape is independent of font rendering. */
export function TileLabelToggleButton({
  className,
  showTileLabels,
  onToggle,
}: {
  className: string;
  showTileLabels: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={onToggle}
      aria-pressed={showTileLabels}
      aria-label={showTileLabels ? "Hide tile labels" : "Show tile labels"}
    >
      {showTileLabels ? "A" : <span className="zhong-glyph">中</span>}
    </button>
  );
}

export function WindBadge({ seat, dealer }: { seat: Seat; dealer: Seat }) {
  const wind = seatWindOf(seat, dealer);
  const showTileLabels = useContext(TileLabelContext);
  return (
    <span className={`wind-badge${seat === dealer ? " wind-badge--dealer" : ""}`}>
      {WIND_GLYPH[wind]} {showTileLabels ? WIND_ENGLISH[wind] : WIND_PINYIN[wind]}
    </span>
  );
}

/* Show a deadline only to the player making the decision. */
export function TurnTimer({ deadlineAt }: { deadlineAt: number }) {
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, deadlineAt - Date.now()));
  useEffect(() => {
    const tick = () => setRemainingMs(Math.max(0, deadlineAt - Date.now()));
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [deadlineAt]);
  const seconds = Math.ceil(remainingMs / 1000);
  return (
    <div className={`turn-timer${seconds <= 5 ? " turn-timer--low" : ""}`}>{seconds}</div>
  );
}

export function concealedCount(player: PlayerState): number {
  let n = 0;
  for (let i = 0; i < player.concealed.length; i++) n += player.concealed[i]!;
  return n;
}

/* Swap the outer dimensions for quarter turns so rotated content occupies the correct layout
 * space. */
export function Rotated({
  width,
  height,
  rotation,
  className,
  style,
  children,
}: {
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const swapped = rotation === 90 || rotation === 270;
  return (
    <div
      className={className}
      style={{ position: "relative", width: swapped ? height : width, height: swapped ? width : height }}
    >
      <div
        style={{
          position: "absolute",
          top: "50%",
          left: "50%",
          width,
          height,
          transform: rotation === 0 ? "translate(-50%, -50%)" : `translate(-50%, -50%) rotate(${rotation}deg)`,
          ...style,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/* Concealed racks use shadows directed away from the felt. */
export function BackTile({ side, size }: { side: Side; size?: { w: number; h: number } }) {
  const vertical = side === "left" || side === "right";
  const w = size ? size.w : vertical ? DISCARD_TILE_H : DISCARD_TILE_W;
  const h = size ? size.h : vertical ? DISCARD_TILE_W : DISCARD_TILE_H;
  const shadow =
    side === "top"
      ? "0 -3px 0 #1a3a2a, 0 -6px 0 #0c1c14, 0 -9px 10px rgba(0,0,0,.5)"
      : side === "left"
        ? "-3px 0 0 #1a3a2a, -6px 0 0 #0c1c14, -9px 0 10px rgba(0,0,0,.5)"
        : side === "right"
          ? "3px 0 0 #1a3a2a, 6px 0 0 #0c1c14, 9px 0 10px rgba(0,0,0,.5)"
          : "0 3px 0 #1a3a2a, 0 6px 0 #0c1c14, 0 9px 10px rgba(0,0,0,.5)";
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: 2,
        backgroundColor: "#2f6047",
        backgroundImage:
          "radial-gradient(rgba(0,0,0,.18) 1px, transparent 1px), linear-gradient(#5aa079, #357051)",
        backgroundSize: "4px 4px, auto",
        boxShadow: shadow,
        border: "1px solid rgba(190,235,205,.18)",
      }}
    />
  );
}

/* Flowers follow melds as exposed tiles but remain separate groups. */
export function MeldGroup({
  melds,
  flowers = [],
  rotation,
  tileSize = { w: DISCARD_TILE_W, h: DISCARD_TILE_H },
  hoveredTile,
  setHoveredTile,
  emphasis = null,
}: {
  melds: MeldedSet[];
  flowers?: TileId[];
  rotation: 0 | 90 | 180 | 270;
  tileSize?: { w: number; h: number };
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
  /* Tutorial highlight that overrides hover emphasis. */
  emphasis?: ReadonlySet<TileId> | null;
}) {
  const rotClass =
    rotation === 180 ? " meld-row--rot180" : rotation === 90 ? " meld-row--rot90" : rotation === 270 ? " meld-row--rot270" : "";
  return (
    <div className={`meld-row${rotClass}`}>
      {melds.map((meld, i) => (
        <span className="meld" key={i}>
          {meld.tiles.map((tile, j) => meld.hidden ? <BackTile side="bottom" size={tileSize} key={j} /> : (
            <Tile
              face={tileFace(tile)}
              w={tileSize.w}
              h={tileSize.h}
              key={j}
              highlight={emphasis ? emphasis.has(tile) : hoveredTile === tile}
              dimmed={emphasis ? !emphasis.has(tile) : hoveredTile !== null && hoveredTile !== tile}
              onMouseEnter={() => setHoveredTile(tile)}
              onMouseLeave={() => setHoveredTile(null)}
            />
          ))}
        </span>
      ))}
      {flowers.map((tile, i) => (
        <span className="meld" key={`flower${i}`}>
          <Tile
            face={tileFace(tile)}
            w={tileSize.w}
            h={tileSize.h}
            highlight={emphasis ? emphasis.has(tile) : hoveredTile === tile}
            dimmed={emphasis ? !emphasis.has(tile) : hoveredTile !== null && hoveredTile !== tile}
            onMouseEnter={() => setHoveredTile(tile)}
            onMouseLeave={() => setHoveredTile(null)}
          />
        </span>
      ))}
    </div>
  );
}

function OpponentPanel({
  side,
  game,
  mySeat,
  lobbySeats,
  hoveredTile,
  setHoveredTile,
  showScore,
}: {
  side: Side;
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
  showScore?: boolean;
}) {
  const seat = seatForSide(side, mySeat);
  const player = game.players[seat]!;
  const isTurn = (game.phase === "draw" || game.phase === "discard") && game.current === seat;
  const vertical = side === "left" || side === "right";
  const count = concealedCount(player);

  const label = (
    <div className={`opp-label${isTurn ? " opp-label--active" : ""}`}>
      <span className={`opp-name${seat === game.dealer ? " opp-name--dealer" : ""}`}>{seatDisplayName(seat, mySeat, lobbySeats)}</span>
      <WindBadge seat={seat} dealer={game.dealer} />
      {showScore && <span className="opp-score">{game.scores[seat]}</span>}
    </div>
  );

  // Anchor labels to the reserved rack so a changing tile count cannot move them.
  const backs = (
    <div
      className={`opp-backs${isTurn ? " opp-backs--active" : ""}${vertical ? " opp-backs--vertical" : ""}${side === "right" ? " opp-backs--end" : ""}`}
    >
      {label}
      {Array.from({ length: count }).map((_, i) => (
        <BackTile side={side} key={i} />
      ))}
    </div>
  );

  if (side === "top") {
    // Stretch the top panel across the felt's column to center its rack over the felt.
    return (
      <div className="opp opp--top">
        {backs}
        {/* Reserve meld height even when empty so the first meld cannot move the felt. */}
        <div className="opp-meld-reserve">
          <MeldGroup
            melds={player.melds.map(meld => !meld.exposed ? { ...meld, hidden: true } : meld)}
            flowers={player.flowers}
            rotation={ROTATION[side]}
            hoveredTile={hoveredTile}
            setHoveredTile={setHoveredTile}
          />
        </div>
      </div>
    );
  }

  // Reserve side meld boxes before any meld is exposed; each side faces inward.
  return (
    <div className={`opp opp--${side}`}>
      <div className={`opp-row${side === "right" ? " opp-row--end" : ""}`}>
        {side === "left" ? (
          <>
            <div className="opp-meld-box">
              <MeldGroup
                melds={player.melds.map(meld => !meld.exposed ? { ...meld, hidden: true } : meld)}
                flowers={player.flowers}
                rotation={ROTATION[side]}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
            </div>
            {backs}
          </>
        ) : (
          <>
            {backs}
            <div className="opp-meld-box">
              <MeldGroup
                melds={player.melds.map(meld => !meld.exposed ? { ...meld, hidden: true } : meld)}
                flowers={player.flowers}
                rotation={ROTATION[side]}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* Landscape presents opponents in turn order as upright rows beside the felt. */
function OpponentListItem({
  seat,
  game,
  mySeat,
  lobbySeats,
  hoveredTile,
  setHoveredTile,
}: {
  seat: Seat;
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
}) {
  const player = game.players[seat]!;
  const isTurn = (game.phase === "draw" || game.phase === "discard") && game.current === seat;
  const count = concealedCount(player);
  const maxOppTiles = maxHandTiles(game.ruleset);
  const backsWidth = DISCARD_TILE_W * maxOppTiles + 3 * (maxOppTiles - 1);
  return (
    <div className={`opp-list-item${isTurn ? " opp-list-item--active" : ""}`}>
      <div className="opp-list-label">
        <span className={`opp-name${seat === game.dealer ? " opp-name--dealer" : ""}`}>
          {seatDisplayName(seat, mySeat, lobbySeats)}
        </span>
        <WindBadge seat={seat} dealer={game.dealer} />
      </div>
      <div
        className={`opp-list-backs${isTurn ? " opp-list-backs--active" : ""}`}
        style={{ width: backsWidth }}
      >
        {Array.from({ length: count }).map((_, i) => (
          <BackTile side="top" key={i} />
        ))}
      </div>
      <div className="opp-list-melds">
        <MeldGroup
          melds={player.melds.map(meld => !meld.exposed ? { ...meld, hidden: true } : meld)}
          flowers={player.flowers}
          rotation={0}
          hoveredTile={hoveredTile}
          setHoveredTile={setHoveredTile}
        />
      </div>
    </div>
  );
}

function DiscardZone({
  zone,
  tiles,
  lastInPlay,
  hideLastTile,
  hoveredTile,
  setHoveredTile,
}: {
  zone: Side;
  tiles: TileId[];
  lastInPlay: boolean;
  /* Hide the destination tile while its discard flash is playing. */
  hideLastTile: TileId | null;
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
}) {
  // Keep local discard coordinates unchanged; Rotated handles the outer dimensions.
  return (
    <div className={`discard-cell discard-cell--${zone}`}>
      <Rotated width={DISCARD_LOCAL_W} height={DISCARD_LOCAL_H} rotation={ROTATION[zone]}>
        <div className="discard-grid" style={{ width: DISCARD_LOCAL_W, height: DISCARD_LOCAL_H }}>
          {tiles.map((tile, i) => {
            if (i === tiles.length - 1 && tile === hideLastTile) return null;
            const { x, y } = discardTilePosition(i);
            // Hover highlighting takes precedence over the last-discard highlight.
            const isLastDiscard = lastInPlay && i === tiles.length - 1;
            const highlight = hoveredTile === null ? isLastDiscard : hoveredTile === tile;
            return (
              <Tile
                face={tileFace(tile)}
                w={DISCARD_TILE_W}
                h={DISCARD_TILE_H}
                key={i}
                style={{ position: "absolute", left: x, top: y }}
                highlight={highlight}
                dimmed={hoveredTile !== null && !highlight}
                onMouseEnter={() => setHoveredTile(tile)}
                onMouseLeave={() => setHoveredTile(null)}
              />
            );
          })}
        </div>
      </Rotated>
    </div>
  );
}

export function gangActionTiles(
  action: Extract<Action, { type: "gang" }>,
  human: PlayerState,
  game: GameState,
): TileId[] {
  if (game.ruleset !== "wenzhou" || game.jokerTile === null) {
    return [action.tile, action.tile, action.tile, action.tile];
  }
  if (action.added) {
    const peng = human.melds.find((m) => m.kind === "peng" && m.tiles[0] === action.tile);
    const existing = peng?.tiles ?? [action.tile, action.tile, action.tile];
    const restrictToReal = (game.wenzhouRules?.noWildcardClaims ?? false) || !game.wenzhouRules?.allowWildcardGangUpgrade;
    const added = spendForIdentity(human.concealed, action.tile, 1, game.jokerTile, restrictToReal)?.[0];
    return [...existing, added ?? action.tile];
  }
  const spent = spendForIdentity(human.concealed, action.tile, 4, game.jokerTile);
  return spent ?? [action.tile, action.tile, action.tile, action.tile];
}

/* Place action choices over the player's discard zone to leave room for multiple legal melds. */
function ActionOverlay({
  canZimo,
  zimoFan,
  canFlowerWin,
  flowerActions,
  pendingFlower,
  unqualifiedPoints,
  gangActions,
  gangTiles,
  myClaim,
  claimActions,
  claimButtonLabel,
  claimType,
  claimTile,
  passAction,
  canMaidi,
  canDingdi,
  dispatch,
}: {
  canZimo: boolean;
  zimoFan: number | "limit" | null;
  canFlowerWin: boolean;
  flowerActions: Action[];
  pendingFlower: TileId | null;
  unqualifiedPoints: number | null;
  gangActions: Action[];
  gangTiles: TileId[][];
  myClaim: boolean;
  claimActions: Action[];
  claimButtonLabel: string;
  claimType: ClaimType | undefined;
  claimTile: TileId | undefined;
  passAction: Action | undefined;
  canMaidi: boolean;
  canDingdi: boolean;
  dispatch: (action: Action) => void;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [anchorRect, setAnchorRect] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const update = () => {
      const el = anchorRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setAnchorRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    if (anchorRef.current) resizeObserver.observe(anchorRef.current);
    window.addEventListener("resize", update);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  return (
    <div className="action-overlay" ref={anchorRef}>
      {anchorRect &&
        createPortal(
          <div
            className="action-overlay-center"
            style={{
              position: "fixed",
              left: anchorRect.left + anchorRect.width / 2,
              top: anchorRect.top + anchorRect.height / 2,
              transform: "translate(-50%, -50%)",
            }}
          >
            <div className="action-overlay-card">
              {unqualifiedPoints !== null && <span className="mcr-qualification">{unqualifiedPoints}/8 points. Discard to improve.</span>}
              {pendingFlower !== null && <Tile face={tileFace(pendingFlower)} w={32} h={44} highlight />}
              {flowerActions.map(action => <button type="button" className="btn-pixel btn-pixel--sm" key={action.type} onClick={() => dispatch(action)}>{action.type === "replace-flower" ? "Replace" : "Discard"}</button>)}
              {canMaidi && (
                <>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--sm"
                    onClick={() => dispatch({ type: "maidi" })}
                  >
                    Maidi (raise stake)
                  </button>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--ghost"
                    onClick={() => dispatch({ type: "skip-maidi" })}
                  >
                    Skip
                  </button>
                </>
              )}
              {canDingdi && (
                <>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--sm"
                    onClick={() => dispatch({ type: "dingdi" })}
                  >
                    Dingdi (counter)
                  </button>
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--ghost"
                    onClick={() => dispatch({ type: "skip-dingdi" })}
                  >
                    Skip
                  </button>
                </>
              )}
              {canZimo && (
                <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => dispatch({ type: "zimo" })}>
                  Zimo{zimoFan !== null ? ` (${zimoFan === "limit" ? "LIMIT" : zimoFan})` : ""}
                </button>
              )}
              {canFlowerWin && (
                <button
                  type="button"
                  className="btn-pixel btn-pixel--sm"
                  onClick={() => dispatch({ type: "flower-win" })}
                >
                  Flower win
                </button>
              )}
              {gangActions.map((action, i) =>
                action.type === "gang" ? (
                  <button type="button" className="btn-pixel claim-option" key={i} onClick={() => dispatch(action)}>
                    {action.added && <span className="claim-option-label">+</span>}
                    {(gangTiles[i] ?? [action.tile, action.tile, action.tile, action.tile]).map((tile, j) => (
                      <Tile face={tileFace(tile)} w={34} h={46} key={j} />
                    ))}
                  </button>
                ) : null,
              )}
              {myClaim && claimType === "hu" && (
                // A hu previews the discarded tile rather than its internal action marker.
                <button
                  type="button"
                  className="btn-pixel claim-option"
                  onClick={() => claimActions[0] && dispatch(claimActions[0])}
                >
                  {claimButtonLabel}
                  {claimTile !== undefined && <Tile face={tileFace(claimTile)} w={34} h={46} highlight />}
                </button>
              )}
              {myClaim &&
                claimType !== "hu" &&
                // Render every candidate because wildcard claims can have multiple legal physical melds.
                claimActions.map((action, i) =>
                  action.type === "claim" ? (
                    <button type="button" className="btn-pixel claim-option" key={i} onClick={() => dispatch(action)}>
                      {action.meld.map((tile, j) => (
                        <Tile face={tileFace(tile)} w={34} h={46} key={j}
                          highlight={claimTile !== undefined && j === action.meld.indexOf(claimTile)} />
                      ))}
                    </button>
                  ) : null,
                )}
              {myClaim && passAction && (
                <button type="button" className="btn-pixel btn-pixel--ghost" onClick={() => dispatch(passAction)}>
                  Pass
                </button>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

export function DiscardFlash({
  zone,
  tile,
  index,
  geometry = DEFAULT_DISCARD_GEOMETRY,
  startX,
  startY,
  flashW,
  flashH,
  anchorClassName,
  anchorStyle,
}: {
  zone: Side;
  tile: TileId;
  index: number;
  geometry?: DiscardGeometry;
  startX?: number;
  startY?: number;
  flashW: number;
  flashH: number;
  anchorClassName?: string;
  anchorStyle?: CSSProperties;
}) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  const [targetRect, setTargetRect] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null,
  );
  useLayoutEffect(() => {
    const update = () => {
      const el = probeRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      setTargetRect({ left: r.left, top: r.top, width: r.width, height: r.height });
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    if (anchorRef.current) resizeObserver.observe(anchorRef.current);
    if (probeRef.current) resizeObserver.observe(probeRef.current);
    window.addEventListener("resize", update);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("resize", update);
    };
  }, []);

  const localSize = discardLocalSize(geometry);
  const { x, y } = discardTilePosition(index, geometry);

  return (
    <div
      className={anchorClassName ?? `discard-cell discard-cell--${zone} discard-flash`}
      style={anchorStyle}
      ref={anchorRef}
    >
      <Rotated width={localSize.w} height={localSize.h} rotation={ROTATION[zone]}>
        <div
          ref={probeRef}
          style={{ position: "absolute", left: x, top: y, width: geometry.tileW, height: geometry.tileH }}
        />
      </Rotated>
      {targetRect &&
        (() => {
          const uniformScale = (targetRect.width / geometry.tileW + targetRect.height / geometry.tileH) / 2;
          const targetCenterX = targetRect.left + targetRect.width / 2;
          const targetCenterY = targetRect.top + targetRect.height / 2;
          const startDx = startX !== undefined ? (startX - targetCenterX) / uniformScale : 0;
          const startDy = startY !== undefined ? (startY - targetCenterY) / uniformScale : 0;
          return createPortal(
            <div
              className="discard-flash-center"
              style={{
                position: "fixed",
                left: targetCenterX,
                top: targetCenterY,
                transform: `translate(-50%, -50%) scale(${uniformScale})`,
              }}
            >
              <div
                className="discard-flash-tile"
                style={
                  {
                    "--flash-start-dx": `${startDx}px`,
                    "--flash-start-dy": `${startDy}px`,
                    "--flash-rot": `${FLASH_ROTATION[zone]}deg`,
                    // Match the destination tile's true rendered width for every flash size.
                    "--flash-landing-scale": String(geometry.tileW / flashW),
                    animationDuration: `${FLASH_DURATION_MS}ms`,
                  } as CSSProperties
                }
              >
                <Tile face={tileFace(tile)} w={flashW} h={flashH} />
              </div>
            </div>,
            document.body,
          );
        })()}
    </div>
  );
}

/* LAN development may lack navigator.clipboard; retain the synchronous copy fallback. */
function copyText(text: string): boolean {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
    return true;
  }
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

function RoomCodeDisplay({
  roomCode,
  autoCopy,
  inline,
}: {
  roomCode: string;
  autoCopy: boolean;
  inline?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const autoCopyRanFor = useRef<string | null>(null);

  const copy = () => {
    const base = import.meta.env.VITE_PUBLIC_URL ?? `${window.location.origin}${window.location.pathname}`;
    if (copyText(`${base}?room=${roomCode}`)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  useEffect(() => {
    if (autoCopy && autoCopyRanFor.current !== roomCode) {
      autoCopyRanFor.current = roomCode;
      copy();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoCopy, roomCode]);

  return inline ? (
    <button type="button" className="ruleset-card-name-reset" onClick={copy}>
      <span className="ruleset-card-name">ROOM {roomCode}</span>{" "}
      <span className="ruleset-card-name ruleset-card-hint">{copied ? "copied!" : "copy invite"}</span>
    </button>
  ) : (
    <button type="button" className="brand-sub brand-sub--copy" onClick={copy}>
      <span className="brand-sub-copy-code">ROOM {roomCode}</span>
      <span className="brand-sub-copy-hint">{copied ? "copied!" : "copy invite"}</span>
    </button>
  );
}

/* Names persist across tabs and visits; room tokens remain scoped to a tab. */
const LAST_NAME_KEY = "mahjong-last-name";

function NameField({
  name,
  setNameChecked,
  nameError,
}: {
  name: string;
  setNameChecked: (value: string) => void;
  nameError: boolean;
}) {
  return (
    <div className="setup-name-section">
      <div className="rules-title">Your name</div>
      <input
        className={`setup-select${nameError ? " setup-select--error" : ""}`}
        value={name}
        maxLength={16}
        onChange={(e) => setNameChecked(e.target.value)}
      />
    </div>
  );
}

function OnlineLobby({
  online,
  onBack,
  onStartGame,
  initialJoinCode,
  resumeEvenIfSolo,
  name,
  setNameChecked,
  nameError,
  setNameError,
  hideNameField,
}: {
  online: ReturnType<typeof useMultiplayerGame>;
  onBack: () => void;

  onStartGame: () => void;

  initialJoinCode: string | null;
  /* A page reload may resume an otherwise empty room; re-entering the lobby during a session
   * should not. */
  resumeEvenIfSolo: boolean;
  name: string;
  setNameChecked: (value: string) => void;
  nameError: boolean;
  setNameError: (value: boolean) => void;
  /* Set when the parent is already rendering the name field itself. */
  hideNameField?: boolean;
}) {
  const [joinCode, setJoinCode] = useState(initialJoinCode ?? "");
  // Show validation only after an attempted action, then clear it when that field changes.
  const [codeError, setCodeError] = useState(false);
  const { roomCode, mySeat, lobbySeats, hostSeat, joinOrder, error, config, setConfig, hasStoredSession, reconnect } =
    online;

  useEffect(() => {
    if (hasStoredSession) reconnect({ resumeEvenIfSolo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (roomCode === null) {
    return (
      <div className={`setup-card${initialJoinCode ? "" : " setup-card--wide"}`}>
            {!hideNameField && <NameField name={name} setNameChecked={setNameChecked} nameError={nameError} />}
            {initialJoinCode ? (
              // Invite links already supply the room code, so only the name is editable here.
              <button
                type="button"
                className="btn-pixel"
                onClick={() => (name.trim() ? online.joinRoom(initialJoinCode, name.trim()) : setNameError(true))}
              >
                Join
              </button>
            ) : (
              <div className="setup-columns">
                <div className="setup-column">
                  <div className="rules-title">Create room</div>
                  <div className="setup-column-body">
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={() => (name.trim() ? online.createRoom(name.trim()) : setNameError(true))}
                    >
                      Create
                    </button>
                  </div>
                </div>
                <div className="setup-column-divider" />
                <div className="setup-column">
                  <div className="rules-title">Join room</div>
                  <div className="setup-column-body">
                    <label className="setup-field">
                      <span>Room code</span>
                      <input
                        className={`setup-select${codeError ? " setup-select--error" : ""}`}
                        value={joinCode}
                        maxLength={5}
                        inputMode="numeric"
                        pattern="[0-9]*"
                        onChange={(e) => {
                          setJoinCode(e.target.value.replace(/\D/g, ""));
                          setCodeError(false);
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={() => {
                        const okName = name.trim().length > 0;
                        const okCode = joinCode.trim().length > 0;
                        if (okName && okCode) online.joinRoom(joinCode.trim(), name.trim());
                        if (!okName) setNameError(true);
                        if (!okCode) setCodeError(true);
                      }}
                    >
                      Join
                    </button>
                  </div>
                </div>
              </div>
            )}
        {error && <p className="setup-error">{error}</p>}
        <div className="win-actions">
          <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onBack}>
            Back
          </button>
        </div>
      </div>
    );
  }

  const isHost = mySeat === hostSeat;
  const emptySeatOrder = ([0, 1, 2, 3] as Seat[]).filter((s) => !joinOrder.includes(s));
  const displaySeatOrder = [...joinOrder, ...emptySeatOrder];
  return (
    <div className="setup-card setup-card--settings">
      <ul className="rules-list">
        {displaySeatOrder.map((i) => {
          const seat = lobbySeats[i];
          return (
            <li className="rules-row" key={i}>
              <span className="rules-name">
                {i === mySeat ? (seat?.name ?? "YOU") : (seat?.name ?? "— empty (bot) —")}
              </span>
              <span className="rules-fan">{seat && !seat.connected ? "disconnected" : ""}</span>
            </li>
          );
        })}
      </ul>
      {isHost ? (
        <MatchConfigFields config={config} setConfig={setConfig} isOnline />
      ) : (
        <p>Waiting for the host to start the game…</p>
      )}
      {error && <p className="setup-error">{error}</p>}
      <div className="win-actions">
        <button type="button" className="btn-pixel btn-pixel--ghost" onClick={online.newGame}>
          Leave room
        </button>
        {isHost && (
          <button type="button" className="btn-pixel" onClick={onStartGame}>
            Start game
          </button>
        )}
      </div>
    </div>
  );
}

function WinBanner({
  game,
  mySeat,
  lobbySeats,
  onNext,
  onNewGame,
  gameOver,
  tutorialFinish,
}: {
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  onNext: () => void;
  onNewGame: () => void;
  gameOver: boolean;
  /* Replaces the hand-end actions; they stay hidden until the tutorial reaches its last step. */
  tutorialFinish?: { visible: boolean; onPlaySolo: () => void; onMenu: () => void };
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  useFitScale(cardRef, true, 16);
  const [activeFan, setActiveFan] = useState<number | null>(null);
  const [hoveredMcrFan, setHoveredMcrFan] = useState<number | null>(null);
  const settlement = settleScore(game);
  const finalStandings = gameOver && (
    <div className="win-score">
      <div className="win-fan">Final results</div>
      <ul>
        {[...(nextHandConfig(game).scores ?? game.scores)]
          .map((pts, seatIndex) => ({ seat: seatIndex as Seat, pts }))
          .sort((a, b) => b.pts - a.pts)
          .map(({ seat, pts }) => (
            <li key={seat}>
              {seatDisplayName(seat, mySeat, lobbySeats)} <span className="win-val">{pts}</span>
            </li>
          ))}
      </ul>
    </div>
  );
  if (game.phase === "draw-game") {
    return (
      <div className="win-overlay">
        <div className="win-card" ref={cardRef}>
          <h2>{gameOver ? "Game over" : "Draw game"}</h2>
          {!gameOver && <p>The wall is exhausted with no winner.</p>}
          <div className="win-hands">
            {([0, 1, 2, 3] as Seat[]).map((seat) => (
              <div className="win-hands-row" key={seat}>
                <span className="win-hands-name">{seatDisplayName(seat, mySeat, lobbySeats)}</span>
                <div className="win-hand">
                  {tilesFromCounts(fullHandCounts(game.players[seat]!)).map((tile, i) => (
                    <Tile face={tileFace(tile)} w={34} h={48} key={i} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          {finalStandings}
          <div className="win-actions">
            {!gameOver && (
              <button type="button" className="btn-pixel" onClick={onNext}>
                Next hand
              </button>
            )}
            <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onNewGame}>
              Leave game
            </button>
          </div>
        </div>
      </div>
    );
  }
  if (game.phase !== "won" || game.winner === null || game.winnerType === null) return null;
  const score = scoreWinner(game);
  const mcrScore = scoreMcrWinner(game);
  const counts = fullHandCounts(game.players[game.winner]!);
  if (game.winnerType === "hu" && game.winningTile !== null) counts[game.winningTile]!++;
  const winHandTiles = [...(mcrScore ? mcrScore.decomposition.groups.flatMap(group => group.tiles) : tilesFromCounts(counts)), ...game.players[game.winner]!.flowers];
  const winningTileIndex = game.winningTile === null ? -1 : mcrScore
    ? mcrScore.decomposition.groups.slice(0, mcrScore.winningGroup).reduce((sum, group) => sum + group.tiles.length, 0) + mcrScore.decomposition.groups[mcrScore.winningGroup]!.tiles.indexOf(game.winningTile)
    : winHandTiles.indexOf(game.winningTile);
  const activeEntry = activeFan === null ? null : score?.entries[activeFan];
  const activeMcrFan = activeFan ?? hoveredMcrFan;
  const mcrEntry = activeMcrFan === null ? null : mcrScore?.entries[activeMcrFan];
  const relevantTiles = mcrEntry && mcrScore ? (() => {
    const indices = new Set<number>();
    let offset = 0;
    mcrScore.decomposition.groups.forEach((group, index) => {
      if (mcrEntry.groups.includes(index)) group.tiles.forEach((tile, position) => { if (mcrEntry.tiles.includes(tile)) indices.add(offset + position); });
      offset += group.tiles.length;
    });
    if (mcrEntry.id === "flower-tiles") for (let i = offset; i < winHandTiles.length; i++) indices.add(i);
    else if (!mcrEntry.groups.length && mcrEntry.tiles.length) indices.add(winningTileIndex);
    return indices;
  })() : activeEntry ? winningPatternIndices(game, activeEntry.name, winHandTiles) : null;
  // Simplified Wenzhou displays win counts; scoring tiers use point totals.
  const scoringTiers = game.wenzhouRules?.scoringTiers ?? false;
  const wenzhouTally = game.ruleset === "wenzhou" && (
    <div className="win-score">
      <div className="win-fan">{scoringTiers ? "Score" : "Wins so far"}</div>
      <ul>
        {nextHandConfig(game)
          .scores!.map((total, seatIndex) => ({ seat: seatIndex as Seat, total }))
          .sort((a, b) => b.total - a.total)
          .map(({ seat, total }) => (
            <li key={seat}>
              {seatDisplayName(seat, mySeat, lobbySeats)} <span className="win-val">{total}</span>
            </li>
          ))}
      </ul>
    </div>
  );
  return (
    <div className="win-overlay">
      <div className="win-card win-card--won" ref={cardRef}>
        <h2>
          {seatDisplayName(game.winner, mySeat, lobbySeats)} won!{game.winnerType === "zimo" ? " (self-draw)" : ""}
        </h2>
        <div className="win-hand">
          {winHandTiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={40} h={56} key={i}
              highlight={relevantTiles ? relevantTiles.has(i) : i === winningTileIndex}
              style={relevantTiles && !relevantTiles.has(i) ? { filter: "grayscale(1) brightness(.6)", opacity: .6 } : undefined} />
          ))}
        </div>
        {score && (
          <div className="win-score">
            <div className="win-fan">
              {score.fan === "limit" ? "Limit hand" : `${score.fan} fan`}
            </div>
            <ul>
              {score.entries.map((e, i) => {
                const info = PATTERN_INFO[e.name] ?? (e.name.endsWith(" Dragon") ? PATTERN_INFO["Dragon Peng"] :
                  e.name === "Consecutive Dealer" ? { tiles: [], description: "One extra fan for each consecutive hand the dealer retains the deal." } : null);
                return (
                  <li key={i} className="win-fan-entry" onMouseEnter={() => setActiveFan(i)} onMouseLeave={() => setActiveFan(null)}>
                    <button type="button" className="win-fan-trigger"
                      onFocus={() => setActiveFan(i)} onBlur={() => setActiveFan(null)}
                      onClick={() => setActiveFan(activeFan === i ? null : i)}>
                      <span>{e.name}</span>
                      <span className="win-val">{e.fan === "limit" ? "Limit" : `${e.fan} fan`}</span>
                    </button>
                    {activeFan === i && info && <WinningPatternTooltip {...info} />}
                  </li>
                );
              })}
            </ul>
            {settlement && (
              <>
                <ul className="win-base">
                  <li>
                    <span>
                      {score.fan === "limit" ? "Limit hand" : (
                        <>
                          {score.fan} fan · {game.halfSpicy ? "half spicy" : "full spicy"}: {game.halfSpicy && score.fan > 4 ? (
                            <>16 × 2<sup>{Math.floor((score.fan - 4) / 2)}</sup>{score.fan % 2 === 0 ? "" : " × 1.5"}</>
                          ) : <>2<sup>{score.fan}</sup></>}
                        </>
                      )}
                      {settlement.base === 2 ** game.fanCap ? " (capped)" : ""}
                    </span>
                    <span className="win-val">= {settlement.base} points</span>
                  </li>
                  {settlement.base === 2 ** game.fanCap && <li>
                    <span>{game.fanCap}-fan cap</span>
                    <span className="win-val">{2 ** game.fanCap} points</span>
                  </li>}
                </ul>
                <div className="win-subheading">Payments to {seatDisplayName(game.winner, mySeat, lobbySeats)}</div>
                <ul>
                  {settlement.payments.map((p) => (
                    <li key={p.seat} className="win-payment">
                      <div className="win-payment-line">
                        <span>
                          {seatDisplayName(p.seat, mySeat, lobbySeats)}
                          {game.winnerType === "hu" && <small> · discard</small>}
                        </span>
                        <span className="win-val">-{settlement.base} points</span>
                      </div>
                      {p.dealerDoubled && (
                        <>
                          <div className="win-payment-line">
                            <small>{game.winner === game.dealer ? "Winner is dealer" : "Dealer"}</small>
                            <span className="win-val">×2</span>
                          </div>
                          <div className="win-payment-line">
                            <span>Pays</span>
                            <span className="win-val">-{p.points} points</span>
                          </div>
                        </>
                      )}
                    </li>
                  ))}
                  <li className="win-payment-total">
                    <span>{game.winner === mySeat ? "You receive" : `${seatDisplayName(game.winner, mySeat, lobbySeats)} receives`}</span>
                    <span className="win-val">+{settlement.points} points</span>
                  </li>
                </ul>
              </>
            )}
          </div>
        )}
        {mcrScore && <div className="win-score">
          <p>{mcrScore.qualifyingPoints} qualifying points{mcrScore.flowerPoints ? ` + ${mcrScore.flowerPoints} flower points` : ""}</p>
          <ul>{mcrScore.entries.map((entry, index) => <li key={`${entry.id}-${index}`} className="win-fan-entry">
            <button type="button" className="win-fan-trigger" onClick={() => setActiveFan(activeFan === index ? null : index)} onMouseEnter={() => setHoveredMcrFan(index)} onMouseLeave={() => setHoveredMcrFan(null)} onFocus={() => setHoveredMcrFan(index)} onBlur={() => setHoveredMcrFan(null)}>
              <span>{entry.name}</span><span className="win-val">{entry.points} {entry.points === 1 ? "point" : "points"}</span>
            </button>
            {activeMcrFan === index && <WinningPatternTooltip {...mcrPatternInfo(entry.id)} />}
          </li>)}</ul>
          {settlement && <><div className="win-subheading">Payments to {seatDisplayName(game.winner, mySeat, lobbySeats)}</div>
            <ul>{settlement.payments.map(payment => <li key={payment.seat} className="win-payment">
              <div className="win-payment-line"><span>{seatDisplayName(payment.seat, mySeat, lobbySeats)}{game.winnerType === "hu" && payment.seat === game.discarderSeat ? " · winning discard" : ""}</span><span className="win-val">−{payment.points}</span></div>
              <div className="win-payment-line"><small>8 base{payment.points > 8 ? ` + ${mcrScore.totalPoints} hand` : ""}</small></div>
            </li>)}<li><span>{game.winner === mySeat ? "You receive" : `${seatDisplayName(game.winner, mySeat, lobbySeats)} receives`}</span><span className="win-val">+{settlement.points}</span></li></ul>
          </>}
        </div>}
        {!gameOver && wenzhouTally}
        {finalStandings}
        {tutorialFinish ? tutorialFinish.visible && (
          <div className="win-actions">
            <button type="button" className="btn-pixel btn-pixel--tutorial" onClick={tutorialFinish.onPlaySolo}>
              Play solo
            </button>
            <button type="button" className="btn-pixel btn-pixel--ghost btn-pixel--tutorial" onClick={tutorialFinish.onMenu}>
              Back to menu
            </button>
          </div>
        ) : (
          <div className="win-actions">
            {!gameOver && (
              <button type="button" className="btn-pixel" onClick={onNext}>
                Next hand
              </button>
            )}
            <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onNewGame}>
              Leave game
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* Slider positions use an ordered list because Endless has the config value zero. */
/* Use compact labels beside sliders and full labels in summaries. */
const GAME_LENGTH_OPTIONS: { value: number; label: string; shortLabel: string }[] = [
  { value: 1, label: "1 round", shortLabel: "1" },
  { value: 2, label: "2 rounds", shortLabel: "2" },
  { value: 4, label: "4 rounds (full game)", shortLabel: "4" },
  { value: 8, label: "8 rounds", shortLabel: "8" },
  { value: 0, label: "Endless", shortLabel: "Endless" },
];

function gameLengthIndex(value: number): number {
  const i = GAME_LENGTH_OPTIONS.findIndex((o) => o.value === value);
  return i === -1 ? 0 : i;
}

const MIN_FAN_MAX = 5;

const MIN_FAN_DEFAULT = DEFAULT_MATCH_CONFIG.minFan;
const GAME_LENGTH_DEFAULT_INDEX = gameLengthIndex(DEFAULT_MATCH_CONFIG.gameLengthRounds);

// The slider selects discrete table limits.
const FAN_CAP_OPTIONS = [5, 8, 10, 13];

function fanCapIndex(value: number): number {
  const i = FAN_CAP_OPTIONS.indexOf(value);
  return i === -1 ? FAN_CAP_OPTIONS.indexOf(DEFAULT_MATCH_CONFIG.fanCap) : i;
}

const FAN_CAP_DEFAULT_INDEX = fanCapIndex(DEFAULT_MATCH_CONFIG.fanCap);

// Keep the thumb width in sync with App.css; its center travels half a thumb width inside each end.
const SLIDER_THUMB_WIDTH = 14;

// Fix every value badge to the width needed for Endless so sliders align.
const SLIDER_VALUE_WIDTH = "58px";

// Cancel long-press help when movement indicates scrolling.
const LONG_PRESS_MS = 350;
const LONG_PRESS_MOVE_PX = 8;
// Keep help visible after release so the player has time to read it.
const TOOLTIP_LINGER_MS = 1500;

function SliderTicks({ count, defaultIndex }: { count: number; defaultIndex: number }) {
  return (
    <div className="setup-slider-ticks">
      {Array.from({ length: count }, (_, i) => {
        const fraction = i / (count - 1);
        return (
          <span
            key={i}
            className={`setup-slider-tick${i === defaultIndex ? " setup-slider-tick--default" : ""}`}
            style={{
              left: `calc((100% - ${SLIDER_THUMB_WIDTH}px) * ${fraction} + ${SLIDER_THUMB_WIDTH / 2}px)`,
            }}
          />
        );
      })}
    </div>
  );
}

const TIME_BANK_MIN = 5;
const TIME_BANK_MAX = 60;
const TIME_BANK_STEP = 5;
const TIME_BANK_DEFAULT = DEFAULT_MATCH_CONFIG.timeBankSeconds;
const TIME_BANK_INCREMENT_MAX = 10;
const TIME_BANK_INCREMENT_DEFAULT = DEFAULT_MATCH_CONFIG.timeBankIncrementSeconds;
const TIME_BANK_DEFAULT_WENZHOU = 30;
const TIME_BANK_INCREMENT_DEFAULT_WENZHOU = 5;

interface ConfigSummaryEntry {
  label: string;
  info?: PatternInfo;
}

function configSummaryEntries(config: MatchConfig, isOnline?: boolean): ConfigSummaryEntry[] {
  const entries: ConfigSummaryEntry[] = [];
  // Omit settings that are inert for the selected ruleset.
  if (config.ruleset === "hongkong") {
    if (config.minFan !== MIN_FAN_DEFAULT) entries.push({ label: `min fan ${config.minFan}`, info: SETTING_INFO.minFan });
    if (!config.useFlowers) entries.push({ label: "no flowers", info: SETTING_INFO.flowers });
    if (config.useFlowers && config.noFlowersBonus) entries.push({ label: "no-flowers bonus", info: SETTING_INFO.noFlowersBonus });
    if (config.halfSpicy) entries.push({ label: "half spicy", info: SETTING_INFO.halfSpicy });
    if (config.consecutiveDealerBonus) entries.push({ label: "連莊 bonus", info: SETTING_INFO.consecutiveDealerBonus });
    if (config.fanCap !== DEFAULT_MATCH_CONFIG.fanCap) {
      entries.push({ label: `${config.fanCap}-fan cap`, info: SETTING_INFO.fanCap });
    }
  } else if (config.ruleset === "wenzhou") {
    if (config.wenzhouRules.allowWildcardGangUpgrade && !config.wenzhouRules.noWildcardClaims) entries.push({ label: "joker gang promotion", info: SETTING_INFO.allowWildcardGangUpgrade });
    const active = WENZHOU_RULE_ROWS.filter((row) => config.wenzhouRules[row.key]).length;
    if (active === WENZHOU_RULE_ROWS.length) entries.push({ label: "canonical rules" });
    else if (active > 0) entries.push({ label: `${active}/${WENZHOU_RULE_ROWS.length} canonical rules` });
  }
  const lengthIndex = gameLengthIndex(config.gameLengthRounds);
  if (lengthIndex !== GAME_LENGTH_DEFAULT_INDEX) {
    entries.push({ label: GAME_LENGTH_OPTIONS[lengthIndex]!.label.toLowerCase(), info: SETTING_INFO.gameLength });
  }
  if (isOnline) {
    if (!config.timersEnabled) {
      entries.push({ label: "no timer", info: SETTING_INFO.timersEnabled });
    } else {
      const bankDefault = config.ruleset === "wenzhou" ? TIME_BANK_DEFAULT_WENZHOU : TIME_BANK_DEFAULT;
      const incrementDefault =
        config.ruleset === "wenzhou" ? TIME_BANK_INCREMENT_DEFAULT_WENZHOU : TIME_BANK_INCREMENT_DEFAULT;
      if (config.timeBankSeconds !== bankDefault) entries.push({ label: `${config.timeBankSeconds}s bank`, info: SETTING_INFO.timeBank });
      if (config.timeBankIncrementSeconds !== incrementDefault) {
        entries.push({ label: `+${config.timeBankIncrementSeconds}s/turn`, info: SETTING_INFO.timeBankIncrement });
      }
    }
  }
  return entries;
}

function summarizeConfig(config: MatchConfig, isOnline?: boolean): string {
  const entries = configSummaryEntries(config, isOnline);
  return entries.length > 0 ? entries.map((e) => e.label).join(" · ") : "default settings";
}

function ConfigSummaryTooltip({ entries }: { entries: ConfigSummaryEntry[] }) {
  return (
    <div className="pattern-tooltip pattern-tooltip--below">
      <p className="pattern-tooltip-desc waits-tooltip-title">Non-default settings</p>
      <div className="settings-tooltip-list">
        {entries.map((entry, i) => (
          <div className="settings-tooltip-entry" key={i}>
            <span className="settings-tooltip-label">{entry.label}</span>
            {entry.info && <p className="pattern-tooltip-desc">{entry.info.description}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}

function MatchConfigFields({
  config,
  setConfig,
  isOnline,
}: {
  config: MatchConfig;
  setConfig: (config: MatchConfig) => void;
  /* Solo decisions have no deadline, so timer settings appear only online. */
  isOnline?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded]);
  const isMobile = useIsMobile();
  // Reset editable settings while preserving the ruleset selected on the previous screen.
  const isWenzhou = config.ruleset === "wenzhou";
  const defaultTimeBankSeconds = isWenzhou ? TIME_BANK_DEFAULT_WENZHOU : TIME_BANK_DEFAULT;
  const defaultTimeBankIncrementSeconds = isWenzhou
    ? TIME_BANK_INCREMENT_DEFAULT_WENZHOU
    : TIME_BANK_INCREMENT_DEFAULT;
  const resetToDefaults = () => {
    setConfig({
      ...config,
      minFan: config.ruleset === "mcr" ? 8 : MIN_FAN_DEFAULT,
      gameLengthRounds: GAME_LENGTH_OPTIONS[GAME_LENGTH_DEFAULT_INDEX]!.value,
      useFlowers: true,
      noFlowersBonus: false,
      halfSpicy: false,
      consecutiveDealerBonus: false,
      fanCap: DEFAULT_MATCH_CONFIG.fanCap,
      wenzhouRules: SIMPLIFIED_WENZHOU_RULES,
      timersEnabled: true,
      timeBankSeconds: defaultTimeBankSeconds,
      timeBankIncrementSeconds: defaultTimeBankIncrementSeconds,
    });
  };
  // Use the summary's defaults so inert settings do not enable Reset.
  const isAtDefaults = summarizeConfig(config, isOnline) === "default settings";
  const [hovered, setHovered] = useState<string | null>(null);
  const tip = (key: string) =>
    hovered === key && SETTING_INFO[key] ? <PatternTooltip {...SETTING_INFO[key]} placement="below" /> : null;
  // Use long-press help on touch; prevent the synthetic click from also changing the setting.
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lingerTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressFired = useRef(false);
  const longPressStart = useRef<{ x: number; y: number } | null>(null);
  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const clearLinger = () => {
    if (lingerTimer.current !== null) {
      clearTimeout(lingerTimer.current);
      lingerTimer.current = null;
    }
  };
  const rowTip = (key: string) =>
    isMobile
      ? {
          onPointerDown: (e: ReactPointerEvent<HTMLLabelElement>) => {
            if (e.pointerType === "mouse") return;
            longPressFired.current = false;
            longPressStart.current = { x: e.clientX, y: e.clientY };
            clearLongPress();
            clearLinger();
            longPressTimer.current = setTimeout(() => {
              longPressFired.current = true;
              setHovered(key);
            }, LONG_PRESS_MS);
          },
          onPointerMove: (e: ReactPointerEvent<HTMLLabelElement>) => {
            const start = longPressStart.current;
            if (!start) return;
            if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > LONG_PRESS_MOVE_PX) clearLongPress();
          },
          onPointerUp: () => {
            clearLongPress();
            if (longPressFired.current) {
              clearLinger();
              lingerTimer.current = setTimeout(() => setHovered((h) => (h === key ? null : h)), TOOLTIP_LINGER_MS);
            }
          },
          onPointerLeave: clearLongPress,
          onPointerCancel: () => {
            clearLongPress();
            if (longPressFired.current) {
              clearLinger();
              lingerTimer.current = setTimeout(() => setHovered((h) => (h === key ? null : h)), TOOLTIP_LINGER_MS);
            }
          },
          onClickCapture: (e: ReactMouseEvent<HTMLLabelElement>) => {
            if (longPressFired.current) {
              e.preventDefault();
              e.stopPropagation();
            }
            longPressFired.current = false;
          },
        }
      : {
          onMouseEnter: () => setHovered(key),
          onMouseLeave: () => setHovered(null),
        };

  const wenzhouRuleRow = ({ key, label }: { key: keyof Omit<WenzhouRules, "simplified">; label: string }) => {
    const needsScoringTiers = key === "caishenQian" || key === "sanBei" || key === "maidiDingdi";
    const disabled = (needsScoringTiers && !config.wenzhouRules.scoringTiers) || (key === "allowWildcardGangUpgrade" && config.wenzhouRules.noWildcardClaims);
    return (
      <label
        key={key}
        className="setup-field setup-field--check"
        {...rowTip(key)}
      >
        <input
          type="checkbox"
          checked={config.wenzhouRules[key] ?? false}
          disabled={disabled}
          onChange={(e) =>
            setConfig({
              ...config,
              wenzhouRules: { ...config.wenzhouRules, [key]: e.target.checked },
            })
          }
        />
        <span>{label}</span>
        {tip(key)}
      </label>
    );
  };

  const isHongKong = config.ruleset === "hongkong";

  if (!expanded) {
    return (
      <div className="setup-config-summary">
        <span className="setup-config-summary-text">{summarizeConfig(config, isOnline)}</span>
        <div className="setup-config-actions">
          {!isAtDefaults && (
            <button
              type="button"
              className="reset-button"
              onClick={resetToDefaults}
              aria-label="Reset settings to default"
            >
              <span className="info-close-x" />
            </button>
          )}
          <button type="button" className="btn-pixel btn-pixel--ghost btn-pixel--sm" onClick={() => setExpanded(true)}>
            Edit settings
          </button>
        </div>
      </div>
    );
  }

  const columns = (
    <div className="setup-config-columns">
        <div className="setup-config-col">
          {isHongKong && (
            <label
              className="setup-field setup-field--slider"
              {...rowTip("minFan")}
            >
              <span>Minimum fan</span>
              <span className="setup-slider-row">
                <span className="setup-slider-track">
                  <input
                    type="range"
                    className="setup-slider"
                    min={0}
                    max={MIN_FAN_MAX}
                    step={1}
                    value={config.minFan}
                    onChange={(e) => setConfig({ ...config, minFan: Number(e.target.value) })}
                  />
                  <SliderTicks count={MIN_FAN_MAX + 1} defaultIndex={MIN_FAN_DEFAULT} />
                </span>
                <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                  {config.minFan}
                </span>
              </span>
              {tip("minFan")}
            </label>
          )}
          {isHongKong && (
            <label
              className="setup-field setup-field--slider"
              {...rowTip("fanCap")}
            >
              <span>Fan cap</span>
              <span className="setup-slider-row">
                <span className="setup-slider-track">
                  <input
                    type="range"
                    className="setup-slider"
                    min={0}
                    max={FAN_CAP_OPTIONS.length - 1}
                    step={1}
                    value={fanCapIndex(config.fanCap)}
                    onChange={(e) => setConfig({ ...config, fanCap: FAN_CAP_OPTIONS[Number(e.target.value)]! })}
                  />
                  <SliderTicks count={FAN_CAP_OPTIONS.length} defaultIndex={FAN_CAP_DEFAULT_INDEX} />
                </span>
                <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                  {config.fanCap}
                </span>
              </span>
              {tip("fanCap")}
            </label>
          )}
          <label
            className="setup-field setup-field--slider"
            {...rowTip("gameLength")}
          >
            <span>Game length</span>
            <span className="setup-slider-row">
              <span className="setup-slider-track">
                <input
                  type="range"
                  className="setup-slider"
                  min={0}
                  max={GAME_LENGTH_OPTIONS.length - 1}
                  step={1}
                  value={gameLengthIndex(config.gameLengthRounds)}
                  onChange={(e) =>
                    setConfig({ ...config, gameLengthRounds: GAME_LENGTH_OPTIONS[Number(e.target.value)]!.value })
                  }
                />
                <SliderTicks count={GAME_LENGTH_OPTIONS.length} defaultIndex={GAME_LENGTH_DEFAULT_INDEX} />
              </span>
              <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                {GAME_LENGTH_OPTIONS[gameLengthIndex(config.gameLengthRounds)]!.shortLabel}
              </span>
            </span>
            {tip("gameLength")}
          </label>
          {isOnline && (
            <>
              <label
                className="setup-field setup-field--slider"
                {...rowTip("timeBank")}
              >
                <span>Time bank</span>
                <span className="setup-slider-row">
                  <span className="setup-slider-track">
                    <input
                      type="range"
                      className="setup-slider"
                      min={TIME_BANK_MIN}
                      max={TIME_BANK_MAX}
                      step={TIME_BANK_STEP}
                      value={config.timeBankSeconds}
                      disabled={!config.timersEnabled}
                      onChange={(e) => setConfig({ ...config, timeBankSeconds: Number(e.target.value) })}
                    />
                    <SliderTicks
                      count={(TIME_BANK_MAX - TIME_BANK_MIN) / TIME_BANK_STEP + 1}
                      defaultIndex={
                        ((config.ruleset === "wenzhou" ? TIME_BANK_DEFAULT_WENZHOU : TIME_BANK_DEFAULT) - TIME_BANK_MIN) /
                        TIME_BANK_STEP
                      }
                    />
                  </span>
                  <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                    {config.timeBankSeconds}s
                  </span>
                </span>
                {tip("timeBank")}
              </label>
              <label
                className="setup-field setup-field--slider"
                {...rowTip("timeBankIncrement")}
              >
                <span>+ per turn</span>
                <span className="setup-slider-row">
                  <span className="setup-slider-track">
                    <input
                      type="range"
                      className="setup-slider"
                      min={0}
                      max={TIME_BANK_INCREMENT_MAX}
                      step={1}
                      value={config.timeBankIncrementSeconds}
                      disabled={!config.timersEnabled}
                      onChange={(e) => setConfig({ ...config, timeBankIncrementSeconds: Number(e.target.value) })}
                    />
                    <SliderTicks
                      count={TIME_BANK_INCREMENT_MAX + 1}
                      defaultIndex={
                        config.ruleset === "wenzhou" ? TIME_BANK_INCREMENT_DEFAULT_WENZHOU : TIME_BANK_INCREMENT_DEFAULT
                      }
                    />
                  </span>
                  <span className="setup-slider-value" style={{ width: SLIDER_VALUE_WIDTH }}>
                    {config.timeBankIncrementSeconds}s
                  </span>
                </span>
                {tip("timeBankIncrement")}
              </label>
            </>
          )}
          {isWenzhou && (
            <>
              <label
                className="setup-field setup-field--check"
                {...rowTip("wenzhouSimplified")}
              >
                <input
                  type="checkbox"
                  checked={config.wenzhouRules.simplified}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      wenzhouRules: e.target.checked ? SIMPLIFIED_WENZHOU_RULES : CANONICAL_WENZHOU_RULES,
                    })
                  }
                />
                <span>Simplified</span>
                {tip("wenzhouSimplified")}
              </label>
              {WENZHOU_RULE_ROWS_LEFT.map(wenzhouRuleRow)}
              {wenzhouRuleRow({ key: "allowWildcardGangUpgrade", label: "Joker gang promotion (house rule)" })}
            </>
          )}
        </div>
        <div className="setup-column-divider" />
        <div className="setup-config-col">
          {isOnline && (
            <label
              className="setup-field setup-field--check"
              {...rowTip("timersEnabled")}
            >
              <input
                type="checkbox"
                checked={config.timersEnabled}
                onChange={(e) => setConfig({ ...config, timersEnabled: e.target.checked })}
              />
              <span>Turn timer</span>
              {tip("timersEnabled")}
            </label>
          )}
          {isHongKong && (
            <>
              <label
                className="setup-field setup-field--check"
                {...rowTip("flowers")}
              >
                <input
                  type="checkbox"
                  checked={config.useFlowers}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      useFlowers: e.target.checked,
                      noFlowersBonus: e.target.checked ? config.noFlowersBonus : false,
                    })
                  }
                />
                <span>Flowers</span>
                {tip("flowers")}
              </label>
              <label
                className="setup-field setup-field--check"
                {...rowTip("noFlowersBonus")}
              >
                <input
                  type="checkbox"
                  checked={config.noFlowersBonus}
                  disabled={!config.useFlowers}
                  onChange={(e) => setConfig({ ...config, noFlowersBonus: e.target.checked })}
                />
                <span>No-flowers bonus</span>
                {tip("noFlowersBonus")}
              </label>
              <label
                className="setup-field setup-field--check"
                {...rowTip("consecutiveDealerBonus")}
              >
                <input
                  type="checkbox"
                  checked={config.consecutiveDealerBonus}
                  onChange={(e) => setConfig({ ...config, consecutiveDealerBonus: e.target.checked })}
                />
                <span>Consecutive dealer bonus (連莊)</span>
                {tip("consecutiveDealerBonus")}
              </label>
              <label
                className="setup-field setup-field--check"
                {...rowTip("halfSpicy")}
              >
                <input
                  type="checkbox"
                  checked={config.halfSpicy}
                  onChange={(e) => setConfig({ ...config, halfSpicy: e.target.checked })}
                />
                <span>Half spicy (半辣)</span>
                {tip("halfSpicy")}
              </label>
            </>
          )}
          {isWenzhou && WENZHOU_RULE_ROWS_RIGHT.map(wenzhouRuleRow)}
        </div>
    </div>
  );

  return createPortal(
    <div className="win-overlay" onClick={() => setExpanded(false)}>
      <div className="info-card info-card--settings" onClick={(e) => e.stopPropagation()}>
        <div className="info-card-header">
          <span className="info-card-title">Settings</span>
          <button type="button" className="info-close" onClick={() => setExpanded(false)} aria-label="Close">
            <span className="info-close-x" />
          </button>
        </div>
        <div className="info-card-body">{columns}</div>
        <div className="info-card-footer">
          <button type="button" className="btn-pixel" onClick={() => setExpanded(false)}>
            Done
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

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

type RulesetId = "hk" | "wenzhou" | "mcr";
interface RulesetInfo {
  id: RulesetId;
  name: string;
  descriptor: string;

  blurb: string;
  disabled?: boolean;
}
const RULESETS: RulesetInfo[] = [
  {
    id: "hk",
    name: "Hong Kong",
    descriptor: "Classic & Fast",
    blurb: "The traditional Hong Kong ruleset. Fast hands, easy to win. Most widely played.",
  },
  {
    id: "wenzhou",
    name: "Wenzhou",
    descriptor: "Simple & Unique",
    blurb: "Plays with a joker tile and 17-tile hands instead of 14. No fan requirement — first complete hand wins.",
  },
  {
    id: "mcr",
    name: "MCR",
    descriptor: "Official & Complex",
    blurb: "The competitive international ruleset. 81 scoring patterns; eight points required before flowers.",
  },
];

function toEngineRuleset(id: RulesetId): Ruleset {
  return id === "hk" ? "hongkong" : id;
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
  const [mode, setMode] = useState<"solo" | "online" | "tutorial" | null>(() => {
    if (hasStoredOnlineSession()) return "online";
    if (loadStoredSolo()?.started) return "solo";
    return null;
  });
  // Distinguish restoring a page session from re-entering the lobby during the same visit.
  const isInitialOnlineResume = useRef(mode === "online");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [muted, setMutedState] = useState(() => isMuted());
  const toggleMuted = () => {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
  };

  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  // The ruleset is selected before entering either setup flow.
  const [ruleset, setRuleset] = useState<RulesetId>(() => (loadStoredSolo()?.config.ruleset === "mcr" ? "mcr" : loadStoredSolo()?.config.ruleset === "wenzhou" ? "wenzhou" : "hk"));

  const [hoveredRuleset, setHoveredRuleset] = useState<RulesetId | null>(null);
  const rulesetName = RULESETS.find((r) => r.id === ruleset)!.name.toUpperCase();
  // Measure the content footprint so ambient tiles avoid the menu.
  const menuContentRef = useRef<HTMLDivElement>(null);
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
  const tutorial = useTutorial(isMobile);
  const inTutorial = mode === "tutorial";
  useEffect(() => {
    const engineRuleset = toEngineRuleset(ruleset);
    const useFlowers = engineRuleset !== "wenzhou";
    const applyRuleset = (c: MatchConfig): MatchConfig => normalizeMatchConfig({
      ...c,
      ruleset: engineRuleset,
      minFan: engineRuleset === "hongkong" && c.ruleset === "mcr" ? MIN_FAN_DEFAULT : c.minFan,
      useFlowers,
      ...(engineRuleset === "wenzhou"
        ? {
            timeBankSeconds: TIME_BANK_DEFAULT_WENZHOU,
            timeBankIncrementSeconds: TIME_BANK_INCREMENT_DEFAULT_WENZHOU,
          }
        : {}),
    });
    solo.setConfig(applyRuleset);
    online.setConfig(applyRuleset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleset]);
  const active = mode === "online" ? online : inTutorial ? tutorial : solo;
  const { game, dispatch, nextHand, startGame, config, setConfig, started, gameOver } = active;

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
    setAboutOpen(false);
  };
  // Wait for the game to start, despawn the menu tiles, then reveal the board and its controls.
  const [startPhase, setStartPhase] = useState<"idle" | "despawning" | "sweeping">("idle");
  const startedRef = useRef(started);
  useEffect(() => {
    startedRef.current = started;
  }, [started]);
  const startTransitionIdRef = useRef(0);
  const beginStartTransition = useCallback((doStart: () => void, animate: boolean) => {
    const id = ++startTransitionIdRef.current;
    const stillCurrent = () => startTransitionIdRef.current === id;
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

  const [onlineName, setOnlineName] = useState(() => localStorage.getItem(LAST_NAME_KEY) ?? "");
  const [onlineNameError, setOnlineNameError] = useState(false);
  const setOnlineNameChecked = (value: string) => {
    setOnlineName(value);
    setOnlineNameError(false);
    localStorage.setItem(LAST_NAME_KEY, value);
  };
  const tableRef = useRef<HTMLDivElement>(null);
  const boardWidthRef = useRef<HTMLDivElement>(null);
  const oppListRef = useRef<HTMLDivElement>(null);
  const handRowRef = useRef<HTMLDivElement>(null);
  const handFooterRef = useRef<HTMLDivElement>(null);
  // Read the portrait header directly during board measurement to avoid stale React geometry.
  const portraitTopBarRef = useRef<HTMLDivElement>(null);
  // Match the fixed controls' top offset and leave a bottom buffer.
  const cornerLeftRef = useRef<HTMLDivElement>(null);
  useCornerFit(cornerLeftRef, !showMenu, 18, 18);
  const boardChromeReserve = isMobile
    ? {
        width: isPortrait
          ? 0
          : MOBILE_CORNER_RESERVE_WIDTH + MOBILE_LANDSCAPE_LEFT_GAP + MOBILE_LANDSCAPE_RIGHT_RESERVE_WIDTH,
        height: 0,
      }
    : { width: CORNER_RESERVE_WIDTH * 2, height: 0 };
  const boardShellPadding = isMobile
    ? { width: MOBILE_SHELL_HORIZONTAL_PADDING, height: SHELL_VERTICAL_PADDING }
    : { width: SHELL_HORIZONTAL_PADDING, height: SHELL_VERTICAL_PADDING };
  const maxHand = maxHandTiles(game.ruleset);
  const handTileW = isMobile ? (isPortrait ? MOBILE_HAND_TILE_W : MOBILE_LANDSCAPE_HAND_TILE_W) : HAND_TILE_W;
  const handTileH = isMobile ? (isPortrait ? MOBILE_HAND_TILE_H : MOBILE_LANDSCAPE_HAND_TILE_H) : HAND_TILE_H;
  const { handRowTiles: portraitHandRowTiles } = useBoardScale(
    tableRef,
    !showMenu,
    boardShellPadding,
    boardChromeReserve,
    isMobile ? (isPortrait ? MOBILE_HAND_MIN_SCALE : MOBILE_LANDSCAPE_HAND_MIN_SCALE) : null,
    isMobile ? handRowRef : null,
    isMobile ? handFooterRef : null,
    isMobile && isPortrait ? portraitTopBarRef : null,
    isMobile,
    isMobile ? boardWidthRef : null,
    isMobile && !isPortrait ? MOBILE_LANDSCAPE_HAND_RIGHT_RESERVE_WIDTH : null,
    isMobile && !isPortrait ? oppListRef : null,
    isPortrait ? MOBILE_PORTRAIT_HAND_GAP : MOBILE_LANDSCAPE_HAND_GAP,
    maxHand,
    handTileW,
    handTileH,
    HAND_GAP,
    HAND_PAD_X,
    HAND_PAD_Y,
    DRAWN_GAP,
  );
  // Match visible tiles by identity across the entire board.
  const [hoveredTile, setHoveredTile] = useState<TileId | null>(null);
  // Lift only the hovered hand slot, even when the hand contains duplicate tiles.
  const [hoverIndex, setHoverIndex] = useState(-1);
  // Suppress synthetic hover after reordering until the pointer actually moves.
  const suppressHoverRef = useRef(false);
  const lastPointerPosRef = useRef<{ x: number; y: number } | null>(null);
  const HAND_REFLOW_MS = 220;
  useEffect(() => {
    if (isMobile) return;
    const pos = lastPointerPosRef.current;
    if (!pos) {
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.players[mySeat]?.concealed.join(",")]);
  const pendingFlashOriginRef = useRef<{ x: number; y: number } | null>(null);
  const isMyDiscardTurn = game.phase === "discard" && game.current === mySeat;
  const tutorialStep = inTutorial && started ? tutorial.step : null;
  const tutorialLayout: TutorialLayout = !isMobile ? "desktop" : isPortrait ? "portrait" : "landscape";
  const legalDiscardTiles = !isMyDiscardTurn
    ? null
    : tutorialStep
      ? new Set(tutorialStep.expect?.type === "discard" ? [tutorialStep.expect.tile] : [])
      : new Set(getLegalActions(game, mySeat).filter((a) => a.type === "discard").map((a) => a.tile));
  const tutorialTiles = tutorialStep?.highlight && !tutorial.waiting ? new Set(tutorialStep.highlight) : null;
  const canCommitDiscard = (tile: TileId) =>
    isMyDiscardTurn && (legalDiscardTiles === null || legalDiscardTiles.has(tile));
  const discardTile = (tile: TileId, origin?: { x: number; y: number }) => {
    pendingFlashOriginRef.current = origin ?? null;
    dispatch({ type: "discard", tile });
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
      discardTile(tile, { x, y });
      return true;
    },
    onDragStart: (tile, key) => {
      setHoveredTile(tile);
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
  // Keep reference groups mutually exclusive to limit the column's height.
  const [openReferencePanel, setOpenReferencePanel] = useState<"fan" | "joker" | "turnOrder" | string | null>(null);
  const [hoveredPattern, setHoveredPattern] = useState<string | null>(null);
  const [pinnedPattern, setPinnedPattern] = useState<string | null>(null);
  const togglePattern = (name: string) => setPinnedPattern((p) => (p === name ? null : name));
  // Track overlay visibility separately from the selected topic; null means the topic list.
  const [infoOverlayOpen, setInfoOverlayOpen] = useState(false);
  const [lockedFanHovered, setLockedFanHovered] = useState(false);
  const [maxFanHovered, setMaxFanHovered] = useState(false);
  const [settingsSummaryHovered, setSettingsSummaryHovered] = useState(false);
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

  const [flash, setFlash] = useState<{
    seat: Seat;
    tile: TileId;
    key: number;
    index: number;
    startX?: number;
    startY?: number;
  } | null>(null);
  const prevDiscardsRef = useRef(0);
  useLayoutEffect(() => {
    if (game.discards > prevDiscardsRef.current && game.lastDiscard) {
      const { seat, tile } = game.lastDiscard;
      const index = game.players[seat]!.discards.length - 1;
      const origin = seat === mySeat ? pendingFlashOriginRef.current : null;
      pendingFlashOriginRef.current = null;
      setFlash({ seat, tile, key: game.discards, index, startX: origin?.x, startY: origin?.y });
      setTimeout(playDiscardSound, DISCARD_SOUND_DELAY_MS);
    }
    prevDiscardsRef.current = game.discards;
  }, [game.discards, game.lastDiscard, game.players, mySeat]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), FLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  const flashLive = flash !== null && game.players[flash.seat]!.discards.length > flash.index;

  const bestReachable = useMemo(
    () => (game.ruleset === "hongkong" ? bestReachableFan(game, mySeat) : null),
    [game, mySeat],
  );

  const wenzhouWaits = useMemo(() => {
    if (game.ruleset !== "wenzhou") return [];
    const held = currentWaits(game, mySeat);
    if (held.length > 0) return [{ discard: null, waits: held }];
    return getLegalActions(game, mySeat).flatMap(action => {
      if (action.type !== "discard") return [];
      const waits = waitsAfterDiscard(game, mySeat, action.tile);
      return waits.length > 0 ? [{ discard: action.tile, waits }] : [];
    });
  }, [game, mySeat]);

  const connectionNotice = mode === "online" && online.connectionStatus === "disconnected" ? (
    <output className="connection-notice">
      <span>{online.error ?? "Connection lost."}</span>
      {online.hasStoredSession && (
        <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => online.reconnect({ resumeEvenIfSolo: true })}>Reconnect</button>
      )}
    </output>
  ) : null;

  const countTitleClick = () => {
    if (isMobile || !window.matchMedia("(hover: hover)").matches) {
      titleClicks.current = [];
      return;
    }
    titleClicks.current = titleClickWindow(titleClicks.current, performance.now());
    if (titleClicks.current.length >= 8) {
      titleClicks.current = [];
      setSlotsOpen(true);
    }
  };
  if (slotsOpen) return <MahjongSlots onBack={() => setSlotsOpen(false)} muted={muted} onToggleMuted={toggleMuted} />;

  // Keep one menu shell mounted so background animations and the brand remain stable between screens.
  if (showMenu) {
    // Hide menu content while its background tiles finish despawning.
    const menuHidden = startPhase !== "idle";
    return (
      <div className="app-shell">
        <div className="crt-overlay" />
        <div className="vignette-overlay" />
        {!isMobile && <AmbientTileLayer forceDespawn={startPhase === "despawning"} avoidRef={menuContentRef} />}
        <div className="top-right-controls">
          <button type="button" className="about-button" onClick={toggleMuted}>
            {muted ? "Muted" : "Sound"}
          </button>
          <button type="button" className="about-button" onClick={() => setAboutOpen(true)}>
            About
          </button>
        </div>
        {aboutOpen && <AboutOverlay onClose={() => setAboutOpen(false)} />}
        {fullscreenButton}
        {rotateButton}
        <div className={`setup-shell${menuHidden ? " setup-shell--hidden" : ""}`}>
          <div className="setup-shell-content" ref={menuContentRef}>
          <div className="setup-shell-stack">
          <div className="brand-box" ref={setBrandBoxRef} onClickCapture={countTitleClick}>
            <button type="button" className="brand-title brand-title--hero" onClick={goHome}>
              MAHJONG
            </button>
          </div>
          {isMobile && !isPortrait && mode === "online" && online.roomCode === null && (
            <div className="setup-card landscape-name-field">
              <NameField name={onlineName} setNameChecked={setOnlineNameChecked} nameError={onlineNameError} />
            </div>
          )}
          </div>
          {mode === null ? (
            <div className="setup-shell-stack">
              <div className="setup-card ruleset-picker">
                {RULESETS.map((r, i) => (
                  <Fragment key={r.id}>
                    {i > 0 && <div className="setup-column-divider" />}
                    <div
                      className="ruleset-card-wrap"
                      onMouseEnter={() => setHoveredRuleset(r.id)}
                      onMouseLeave={() => setHoveredRuleset(null)}
                    >
                      <button
                        type="button"
                        className={`ruleset-card${ruleset === r.id ? " ruleset-card--selected" : ""}`}
                        disabled={r.disabled}
                        onClick={() => setRuleset(r.id)}
                      >
                        <span className="ruleset-card-name">{r.name}</span>
                      </button>
                      {hoveredRuleset === r.id && (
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
                {ruleset === "hk" && (
                  <button
                    type="button"
                    className="btn-pixel btn-pixel--ghost"
                    onClick={() => {
                      setMode("tutorial");
                      beginStartTransition(tutorial.startGame, !isMobile);
                    }}
                  >
                    Tutorial
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="setup-shell-stack">
              <div className="setup-card ruleset-picker">
                <div className="ruleset-card-wrap ruleset-card-wrap--third">
                  <div className="ruleset-card ruleset-card--selected ruleset-card--static ruleset-card--reserve">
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
                  onStartGame={() => beginStartTransition(online.startGame, !isMobile)}
                  initialJoinCode={inviteRoomCode}
                  resumeEvenIfSolo={isInitialOnlineResume.current}
                  name={onlineName}
                  setNameChecked={setOnlineNameChecked}
                  nameError={onlineNameError}
                  setNameError={setOnlineNameError}
                  hideNameField={isMobile && !isPortrait}
                />
              ) : (
                <div className="setup-card setup-card--settings">
                  <MatchConfigFields config={config} setConfig={setConfig} />
                  <div className="win-actions">
                    <button type="button" className="btn-pixel btn-pixel--ghost" onClick={() => setMode(null)}>
                      Back
                    </button>
                    <button
                      type="button"
                      className="btn-pixel"
                      onClick={() => beginStartTransition(startGame, !isMobile)}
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

  const human = game.players[mySeat]!;

  const justDrawnTile =
    game.phase === "discard" && game.current === mySeat && game.allowSelfDrawWin ? game.lastDraw : null;
  const { tiles: handTiles, drawnIndex } = orderHand(human.concealed, justDrawnTile);

  const myOfferedClaim =
    game.phase === "claim"
      ? currentlyOfferedClaims(game.openClaims).find((c) => c.seat === mySeat)
      : undefined;
  const myClaim = myOfferedClaim !== undefined;

  const isMyMaidiTurn = game.phase === "maidi" && game.maidiActive === null && mySeat === game.dealer;
  const isMyDingdiTurn =
    game.phase === "maidi" && game.maidiActive === true && game.dingdiPending.includes(mySeat);
  const showTurnTimer = deadlineAt !== null && (isMyDiscardTurn || (game.phase === "flower" && game.current === mySeat) || myClaim || isMyMaidiTurn || isMyDingdiTurn);
  const cornerVisibility = startPhase === "sweeping" ? " corner--hidden" : "";

  const isMyFlowerTurn = game.phase === "flower" && game.current === mySeat;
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
  const passAction = myClaim ? legalActions.find((a) => a.type === "pass") : undefined;
  const claimType = myOfferedClaim?.type;
  const claimButtonLabel =
    claimType === "hu"
      ? game.pendingGang
        ? "Rob Gang"
        : "Win"
      : claimType === "peng"
        ? "Peng"
        : claimType === "gang"
          ? "Gang"
          : "Chi";

  let status: string;
  if (game.phase === "won") status = "HAND OVER";
  else if (game.phase === "draw-game") status = "DRAW GAME";
  else if (game.phase === "maidi") {
    status =
      game.maidiActive === null
        ? `${seatLabel(game.dealer, game.dealer).toUpperCase()} MAIDI?`
        : "DINGDI?";
  } else if (myClaim) status = "CLAIM?";
  else if (game.phase === "claim") status = turnAnnouncement(game.lastDiscard!.seat, mySeat, onlineLobbySeats);
  else if (game.phase === "discard" && game.current === mySeat) status = "DISCARD?";
  else status = turnAnnouncement(game.current, mySeat, onlineLobbySeats);

  const isMyTurn = game.current === mySeat && (game.phase === "discard" || game.phase === "draw");

  const waitsPreview: WaitInfo[] =
    isMyDiscardTurn && hoverIndex !== -1 && (legalDiscardTiles === null || legalDiscardTiles.has(handTiles[hoverIndex]!))
      ? waitsAfterDiscard(game, mySeat, handTiles[hoverIndex]!) : [];

  const lockedIn =
    game.ruleset === "hongkong"
      ? lockedInFan(human.melds, human.flowers, seatWindOf(mySeat, game.dealer), game.prevalentWind)
      : null;

  // Reserve three portrait rows even after tiles move into exposed melds.
  const handRowTiles =
    isMobile && isPortrait ? (portraitHandRowTiles ?? Math.ceil(maxHand / 3)) : maxHand;
  // Include the two 2px borders in the row's border-box reservation.
  const handRowWidth = handTileW * handRowTiles + HAND_GAP * (handRowTiles - 1) + HAND_PAD_X * 2 + DRAWN_GAP + 4;
  // Reserve the maximum row count so exposing melds cannot resize or reposition the board.
  const handRowMaxRows = isMobile ? Math.ceil(maxHand / handRowTiles) : 1;
  const handRowMinHeight = handTileH * handRowMaxRows + HAND_GAP * (handRowMaxRows - 1) + HAND_PAD_Y * 2 + 4;

  const renderFanValuesContent = () => game.ruleset === "mcr" ? <McrReference isMobile={isMobile} /> : (
    <>
      <ul className="rules-list">
        {FAN_VALUES_SORTED.filter((entry) => entry.name !== "No Flowers" || game.noFlowersBonus).map((entry) => (
          <Fragment key={entry.name}>
            <li
              className="rules-row"
              onMouseEnter={() => setHoveredPattern(entry.name)}
              onMouseLeave={() => setHoveredPattern(null)}
              onClick={() => togglePattern(entry.name)}
            >
              <span className="rules-name">{entry.name}</span>
              <span className="rules-fan">{entry.fan}</span>
              {!isMobile && (hoveredPattern === entry.name || pinnedPattern === entry.name) && PATTERN_INFO[entry.name] && (
                <PatternTooltip {...PATTERN_INFO[entry.name]!} />
              )}
            </li>
            {isMobile && pinnedPattern === entry.name && PATTERN_INFO[entry.name] && (
              <InlinePatternDetail {...PATTERN_INFO[entry.name]!} onToggle={() => togglePattern(entry.name)} />
            )}
          </Fragment>
        ))}
      </ul>
      <div className="rules-divider" />
      <div className="rules-title">LIMIT HANDS</div>
      <ul className="rules-list">
        {LIMIT_HANDS.map((name) => (
          <Fragment key={name}>
            <li
              className="rules-row"
              onMouseEnter={() => setHoveredPattern(name)}
              onMouseLeave={() => setHoveredPattern(null)}
              onClick={() => togglePattern(name)}
            >
              <span className="rules-name rules-name--limit">{name}</span>
              {!isMobile && (hoveredPattern === name || pinnedPattern === name) && PATTERN_INFO[name] && (
                <PatternTooltip {...PATTERN_INFO[name]!} />
              )}
            </li>
            {isMobile && pinnedPattern === name && PATTERN_INFO[name] && (
              <InlinePatternDetail {...PATTERN_INFO[name]!} onToggle={() => togglePattern(name)} />
            )}
          </Fragment>
        ))}
      </ul>
    </>
  );

  const renderJokerCaishenContent = () => (
    <ul className="rules-list rules-list--text">
      <li className="rules-row rules-row--wildcard">
        <Tile face={tileFace(game.jokerTile!)} w={22} h={30} style={{ flex: "none" }} />
        <span className="rules-wildcard-text">
          <span className="rules-wildcard-name">Joker</span>: the revealed wildcard. It fills in for any tile in any
          meld or the pair. You can hold more than one.
          {game.wenzhouRules?.noDiscardingWildcards
            ? " It can't be discarded — unless it's the only tile left in your hand."
            : " It can be discarded like any other tile."}
          {game.wenzhouRules?.noWildcardClaims &&
            " A held joker can't fund a claimed peng/chi/gang or an upgrade from peng to gang — only your own concealed hand or the final win."}
        </span>
      </li>
      <li className="rules-row rules-row--wildcard">
        <Tile face={tileFace(CAISHEN_TILE)} w={22} h={30} style={{ flex: "none" }} />
        <span className="rules-wildcard-text">
          <span className="rules-wildcard-name">Caishen</span> (White Dragon): also wild, but only in place of the
          joker tile specifically, whatever that is this hand.
          {game.wenzhouRules?.noDiscardingWildcards
            ? " Standing in for the joker, the same discard restriction applies to it."
            : " It can be discarded like any other tile."}
          {game.wenzhouRules?.noWildcardClaims &&
            " The same claim restriction applies to it as to the joker — no funding an exposed meld."}
        </span>
      </li>
    </ul>
  );

  const renderTurnOrderContent = () => game.ruleset === "mcr" ? <ul className="rules-list rules-list--text">
    <li className="rules-row rules-row--text">Dealer advances after every hand, including wins and draws. Four hands make one wind round.</li>
    <li className="rules-row rules-row--text">Eight points before flowers are required to win. Points add directly, with no cap or dealer multiplier.</li>
    <li className="rules-row rules-row--text">Every opponent pays eight points. On a discard win, the discarder also pays the hand value; on self-draw, all three also pay it.</li>
    <li className="rules-row rules-row--text">Drawn flowers may be replaced or discarded. A flower replacement does not earn a gang-replacement bonus.</li>
  </ul> : (
    <ul className="rules-list rules-list--text">
      <li className="rules-row rules-row--text">Dealer is East (dong); the other three seats follow in order.</li>
      <li className="rules-row rules-row--text">
        Dealer keeps the deal on a win or a draw. Otherwise it passes to the next seat, not the winner.
      </li>
      <li className="rules-row rules-row--text">
        A round is four dealer terms, each seat dealing once. Holding the deal still counts as one term, so a round
        can run past four hands. Wind moves on after each round; a full game is four rounds.
      </li>
      {game.consecutiveDealerBonus && (
        <li className="rules-row rules-row--text">
          With the consecutive-dealer bonus on, each extra hand a dealer holds the deal adds +1 fan to the winner.
        </li>
      )}
      {game.ruleset === "wenzhou" ? (
        <li className="rules-row rules-row--text">
          {game.wenzhouRules?.scoringTiers
            ? "Scoring tiers on: wins score Soft/Hard/Double-Limit multipliers on a rising dealer-progression stake — see Scoring Tiers below."
            : "No fan or points here — each win just adds one to that seat's tally."}
        </li>
      ) : (
        <li className="rules-row rules-row--text">
          {game.halfSpicy
            ? `Fan converts to points as 2^fan through 4 fan, then doubles every two fan (half spicy), capped at ${2 ** game.fanCap} points. Limit hands pay that maximum.`
            : `Fan converts to points as 2^fan, capped at ${2 ** game.fanCap} (${game.fanCap}+ fan or a limit hand).`}{" "}
          A self-draw is paid by all three opponents; a discard win is paid by the discarder alone. Either way, the
          dealer pays or collects double.
        </li>
      )}
    </ul>
  );

  const renderRuleGroupContent = (group: (typeof WENZHOU_RULE_GROUPS)[number]) => {
    const active = group.rules.filter((rule) => game.wenzhouRules?.[rule.key]);
    return (
      <ul className="rules-list rules-list--text">
        {active.map((rule) => (
          <li className="rules-row rules-row--text" key={rule.key}>
            <span className="rules-wildcard-name">{rule.label}</span>: {rule.description}
          </li>
        ))}
      </ul>
    );
  };

  const activeRuleGroups =
    game.ruleset === "wenzhou" ? WENZHOU_RULE_GROUPS.filter((g) => g.rules.some((r) => game.wenzhouRules?.[r.key])) : [];
  const fanTopicKey = game.ruleset === "wenzhou" ? "joker" : "fan";

  const infoTopics: { key: string; title: string; content: () => ReactNode }[] = [
    game.ruleset === "wenzhou"
      ? { key: "joker", title: "JOKER & CAISHEN", content: renderJokerCaishenContent }
      : { key: "fan", title: game.ruleset === "mcr" ? "SCORING PATTERNS" : "FAN VALUES", content: renderFanValuesContent },
    ...activeRuleGroups.map((group) => ({
      key: group.groupKey,
      title: group.title,
      content: () => renderRuleGroupContent(group),
    })),
    { key: "turnOrder", title: "TURN ORDER & SCORING", content: renderTurnOrderContent },
  ];

  const portraitFullscreenNudge = isMobile && isPortrait && isFullscreen ? "14px" : "0px";

  return (
    <TileLabelContext.Provider value={showTileLabels}>
    <div
      className={`app-shell${isMobile && !isPortrait ? " app-shell--landscape-board" : ""}`}
      style={{ "--portrait-nudge": portraitFullscreenNudge } as CSSProperties}
    >
      {connectionNotice}
      <div className="crt-overlay" />
      <div className="vignette-overlay" />
      {startPhase === "sweeping" && <div className="crt-sweep-line" />}

      {isMobile && !isPortrait ? (
        <MobileLandscapeBoard
          game={game}
          mySeat={mySeat}
          dispatch={dispatch}
          onlineLobbySeats={onlineLobbySeats}
          showTileLabels={showTileLabels}
          onToggleTileLabels={toggleTileLabels}
          onOpenInfo={() => setInfoOverlayOpen(true)}
          onOpenLeaveConfirm={() => setConfirmLeaveOpen(true)}
          fullscreenSupported={fullscreenSupported}
          isFullscreen={isFullscreen}
          onToggleFullscreen={toggleFullscreen}
          muted={muted}
          onToggleMuted={toggleMuted}
          deadlineAt={deadlineAt}
          tutorial={tutorialStep ? { tiles: tutorialTiles, discardable: legalDiscardTiles } : undefined}
        />
      ) : (
        <>
      {isMobile && isPortrait ? (
        /* Portrait uses a top bar because a side column would overlap the narrow board. */
        <div className={`portrait-header-wrap${cornerVisibility}`} ref={portraitTopBarRef}>
          <div className="portrait-header-row">
            <div className="portrait-title-box">
              <button
                type="button"
                className="portrait-title-box-name"
                onClick={() => setConfirmLeaveOpen(true)}
              >
                MAHJONG
              </button>
              <span className="portrait-title-box-ruleset">
                {game.ruleset === "wenzhou" ? "WENZHOU" : game.ruleset === "mcr" ? "MCR" : "HONG KONG"}
              </span>
              <span className="portrait-title-box-meta">
                WALL {tilesRemaining(game)} · RND {game.roundNumber}
              </span>
            </div>
            {game.ruleset === "wenzhou" && game.jokerTile !== null && (
              <div className="portrait-joker-badge">
                <Tile face={tileFace(game.jokerTile)} w={18} h={25} />
              </div>
            )}
            <button
              type="button"
              className="portrait-header-info-button"
              onClick={() => setInfoOverlayOpen(true)}
              aria-label="Rules & reference"
            >
              <span className="pixel-i-icon" />
            </button>
            <TileLabelToggleButton
              className="portrait-header-tile-labels-toggle"
              showTileLabels={showTileLabels}
              onToggle={toggleTileLabels}
            />
            {mode === "online" && (
              <span className="portrait-top-bar-online">
                {onlineRealCount}P{onlineBotCount > 0 && ` · ${onlineBotCount}B`}
                {onlineBotCount > 0 && online.roomCode && ` · ${online.roomCode}`}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div className={`corner corner--left${cornerVisibility}`} ref={cornerLeftRef}>
          <div className="brand-box">
            <button type="button" className="brand-title" onClick={() => setConfirmLeaveOpen(true)}>MAHJONG</button>
            <div className="brand-rule" />
            <div className="brand-ruleset">{game.ruleset === "wenzhou" ? "WENZHOU" : game.ruleset === "mcr" ? "MCR" : "HONG KONG"}</div>
          </div>
          <div className="status-box">
            {mode === "online" ? (
              <>
                <div className="brand-sub">
                  {onlineRealCount} PLAYER{onlineRealCount === 1 ? "" : "S"}
                  {onlineBotCount > 0 && ` · ${onlineBotCount} BOT${onlineBotCount === 1 ? "" : "S"}`}
                </div>
                {onlineBotCount > 0 && online.roomCode && (
                  <RoomCodeDisplay roomCode={online.roomCode} autoCopy={false} />
                )}
              </>
            ) : (
              <div className="brand-sub status-lines">
                <span>{inTutorial ? "TUTORIAL" : "SOLO"}</span>
                <span className="brand-sub-copy-hint">{inTutorial ? `step ${tutorial.stepIndex + 1} of ${tutorial.stepCount}` : "vs 3 bots"}</span>
              </div>
            )}
          </div>
          <div className="stat-pair">
            <div className="stat-box">
              <span className="stat-label">WALL</span>
              <span className="stat-value">{tilesRemaining(game)}</span>
            </div>
            <div className="stat-box">
              <span className="stat-label">RND</span>
              <span className="stat-value">{game.roundNumber}</span>
            </div>
          </div>
          {game.ruleset === "wenzhou" && game.jokerTile !== null && (
            <div className="joker-box">
              <span className="stat-label">JOKER</span>
              <Tile face={tileFace(game.jokerTile)} w={26} h={36} />
            </div>
          )}
          {(() => {
            const settingsEntries = configSummaryEntries(config, mode === "online");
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
                      {seatDisplayName(seat, mySeat, onlineLobbySeats)}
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
        className={`table-scale${startPhase === "sweeping" ? " table-scale--sweeping" : ""}`}
        ref={tableRef}
      >
      <main className={`board${isMobile && !isPortrait ? " board--landscape-list" : ""}`} ref={boardWidthRef}>
        {isMobile && !isPortrait ? (
          <div className="opp-list" ref={oppListRef}>
            {[1, 2, 3].map((offset) => {
              const seat = ((mySeat + offset) % 4) as Seat;
              return (
                <OpponentListItem
                  key={seat}
                  seat={seat}
                  game={game}
                  mySeat={mySeat}
                  lobbySeats={onlineLobbySeats}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
              );
            })}
            <div className="opp-list-player-melds">
              <MeldGroup
                melds={human.melds}
                flowers={human.flowers}
                emphasis={tutorialTiles}
                rotation={0}
                tileSize={{ w: PLAYER_MELD_TILE_W, h: PLAYER_MELD_TILE_H }}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
            </div>
          </div>
        ) : (
          <>
            <OpponentPanel side="top" game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} showScore={isMobile && isPortrait} />
            <OpponentPanel side="left" game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} showScore={isMobile && isPortrait} />
            <OpponentPanel side="right" game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} showScore={isMobile && isPortrait} />
          </>
        )}

        <div className="felt">
          <div className="felt-inner">
            <div className="felt-frame" />
            {showTurnTimer && <TurnTimer deadlineAt={deadlineAt!} />}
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
                {flashLive && (
                  <DiscardFlash
                    key={flash!.key}
                    zone={sideForSeat(flash!.seat, mySeat)}
                    tile={flash!.tile}
                    index={flash!.index}
                    startX={flash!.startX}
                    startY={flash!.startY}
                    flashW={
                      isMobile && !isPortrait
                        ? MOBILE_LANDSCAPE_FLASH_TILE_W
                        : isMobile
                          ? MOBILE_FLASH_TILE_W
                          : FLASH_TILE_W
                    }
                    flashH={
                      isMobile && !isPortrait
                        ? MOBILE_LANDSCAPE_FLASH_TILE_H
                        : isMobile
                          ? MOBILE_FLASH_TILE_H
                          : FLASH_TILE_H
                    }
                  />
                )}
                {(unqualifiedPoints !== null || isMyFlowerTurn || canZimo || canFlowerWin || gangActions.length > 0 || myClaim || canMaidi || canDingdi) && (
                  <ActionOverlay
                    unqualifiedPoints={unqualifiedPoints}
                    flowerActions={flowerActions}
                    pendingFlower={isMyFlowerTurn ? game.pendingFlower ?? null : null}
                    canZimo={canZimo}
                    zimoFan={zimoFan}
                    canFlowerWin={canFlowerWin}
                    gangActions={gangActions}
                    gangTiles={gangTiles}
                    myClaim={myClaim}
                    claimActions={claimActions}
                    claimButtonLabel={claimButtonLabel}
                    claimType={claimType}
                    claimTile={game.lastDiscard?.tile}
                    passAction={inTutorial ? undefined : passAction}
                    canMaidi={canMaidi}
                    canDingdi={canDingdi}
                    dispatch={dispatch}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="hand-footer" ref={handFooterRef}>
        <div className="hand-footer-inner">
          {!(isMobile && !isPortrait) && (
            <div className="hand-label-float">
              {(!isMobile || isPortrait) && (
                <span className="hand-label-id">
                  <span className={`hand-label-name${mySeat === game.dealer ? " hand-label-name--dealer" : ""}`}>
                    {seatDisplayName(mySeat, mySeat, onlineLobbySeats)}
                  </span>
                  <WindBadge seat={mySeat} dealer={game.dealer} />
                  {isMobile && isPortrait && <span className="hand-label-score">{game.scores[mySeat]}</span>}
                </span>
              )}
              <MeldGroup
                melds={human.melds}
                flowers={human.flowers}
                emphasis={tutorialTiles}
                rotation={0}
                tileSize={{ w: 30, h: 42 }}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
              {!isMobile && lockedIn && lockedIn.fan > 0 && (
                <span
                  className="locked-fan-badge"
                  onMouseEnter={() => setLockedFanHovered(true)}
                  onMouseLeave={() => setLockedFanHovered(false)}
                >
                  +{lockedIn.fan}
                  {lockedFanHovered && <LockedFanTooltip entries={lockedIn.entries} />}
                </span>
              )}
            </div>
          )}
          {isMobile && !isPortrait && (
            <span className="hand-list-label">
              <span className={`hand-label-name${mySeat === game.dealer ? " hand-label-name--dealer" : ""}`}>
                {seatDisplayName(mySeat, mySeat, onlineLobbySeats)}
              </span>
              <WindBadge seat={mySeat} dealer={game.dealer} />
            </span>
          )}
          <div
            className="hand-row"
            ref={handRowRef}
            style={{ width: handRowWidth, minHeight: isMobile ? handRowMinHeight : undefined }}
            onMouseMove={(e) => {
              suppressHoverRef.current = false;
              lastPointerPosRef.current = { x: e.clientX, y: e.clientY };
            }}
            onMouseLeave={() => {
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
                {bestReachable.wait.fan === "limit" ? "LIMIT" : bestReachable.wait.fan}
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
                    {wenzhouWaits.map(option => (
                      <div className="ready-option" key={option.discard ?? "held"}>
                        <div className="ready-discard">
                          {option.discard === null ? "Waiting on" : <>Discard <Tile face={tileFace(option.discard)} w={22} h={30} /> →</>}
                        </div>
                        <div className="ready-waits">
                          {option.waits.map(wait => (
                            <span className="ready-wait" key={wait.tile}>
                              <Tile face={tileFace(wait.tile)} w={22} h={30} /> ×{wait.remaining}
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </span>
            )}
            {handTiles.map((tile, i) => {
              const isDrawn = i === drawnIndex;
              // Apply restrictions only during the player's discard decision.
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
                        dimmed={tutorialTiles ? !tutorialTiles.has(tile) : (!canDiscardThis && !tutorialStep) || (hoveredTile !== null && !(isMyTurn || hoveredTile === tile))}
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
        </>
      )}

      {isMobile ? (
        <>
          {!(isMobile && !isPortrait) && fullscreenButton}
          {!(isMobile && !isPortrait) && rotateButton}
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
      ) : (
        <div className={`corner corner--right${cornerVisibility}`}>
          <div className="corner-icon-row">
            <TileLabelToggleButton
              className={`ml-icon-btn${showTileLabels ? " ml-icon-btn--active" : ""}`}
              showTileLabels={showTileLabels}
              onToggle={toggleTileLabels}
            />
            <button
              type="button"
              className={`ml-icon-btn ml-icon-btn--wide${openReferencePanel === fanTopicKey ? " ml-icon-btn--active" : ""}`}
              onClick={() => setOpenReferencePanel((p) => (p === fanTopicKey ? null : fanTopicKey))}
              aria-label={`${openReferencePanel === fanTopicKey ? "Collapse" : "Expand"} ${game.ruleset === "mcr" ? "scoring patterns" : "fan values"}`}
            >
              {game.ruleset === "mcr" ? "POINTS" : "FAN"}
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
              className={`ml-icon-btn ml-icon-btn--wide${muted ? "" : " ml-icon-btn--active"}`}
              onClick={toggleMuted}
              aria-pressed={!muted}
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted ? "MUTED" : "SOUND"}
            </button>
          </div>
          {openReferencePanel === fanTopicKey && (
            <div className="rules-box">
              {game.ruleset === "wenzhou" ? renderJokerCaishenContent() : renderFanValuesContent()}
            </div>
          )}
          {openReferencePanel === "info" && (
            <div className="rules-box">
              {activeRuleGroups.map((group) => (
                <Fragment key={group.groupKey}>
                  <div className="rules-title">{group.title}</div>
                  {renderRuleGroupContent(group)}
                  <div className="rules-divider" />
                </Fragment>
              ))}
              <div className="rules-title">TURN ORDER &amp; SCORING</div>
              {renderTurnOrderContent()}
            </div>
          )}
        </div>
      )}

      <WinBanner
        game={game}
        mySeat={mySeat}
        lobbySeats={onlineLobbySeats}
        onNext={nextHand}
        onNewGame={leaveGame}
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
    </TileLabelContext.Provider>
  );
}

export default App;
