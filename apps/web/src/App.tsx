import {
  CANONICAL_WENZHOU_RULES,
  currentHandFan,
  currentlyOfferedClaims,
  FAN_VALUES as ENGINE_FAN_VALUES,
  fullHandCounts,
  getLegalActions,
  LIMIT_HAND_NAMES,
  nextHandConfig,
  parseTile,
  scoreWinner,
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
import type { LobbySeat, MatchConfig } from "@mahjong/protocol";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { HUMAN_SEAT, loadStoredSolo, useGame } from "./useGame";
import { hasStoredOnlineSession, useMultiplayerGame } from "./useMultiplayerGame";
import { Tile } from "./Tile";
import { TileLabelContext } from "./TileLabelContext";
import { tileFace } from "./tileArt";
import {
  DISCARD_LOCAL_H,
  DISCARD_LOCAL_W,
  DISCARD_TILE_H,
  DISCARD_TILE_W,
  discardTilePosition,
  flashOffset,
  ROTATION,
  type Side,
} from "./boardMath";
import { orderHand, tilesFromCounts } from "./handUtils";
import { seatLabel } from "./seatLabel";
import "./App.css";

const SIDE_BY_OFFSET: readonly Side[] = ["bottom", "right", "top", "left"];

function seatForSide(side: Side, mySeat: Seat): Seat {
  return (((SIDE_BY_OFFSET.indexOf(side) + mySeat) % 4) as Seat);
}

function sideForSeat(seat: Seat, mySeat: Seat): Side {
  return SIDE_BY_OFFSET[(seat - mySeat + 4) % 4]!;
}

const FLASH_ROTATION: Record<Side, number> = { bottom: 0, top: 180, left: 90, right: -90 };

const WIND_GLYPH: Record<WindName, string> = { dong: "東", nan: "南", xi: "西", bei: "北" };

const WIND_PINYIN: Record<WindName, string> = { dong: "DONG", nan: "NAN", xi: "XI", bei: "BEI" };

const WIND_ENGLISH: Record<WindName, string> = { dong: "EAST", nan: "SOUTH", xi: "WEST", bei: "NORTH" };

function seatDisplayName(seat: Seat, mySeat: Seat, lobbySeats?: (LobbySeat | null)[]): string {
  if (seat === mySeat) return lobbySeats?.[seat]?.name?.toUpperCase() ?? "YOU";
  const real = lobbySeats?.[seat]?.name;
  if (real) return real.toUpperCase();
  return `BOT ${(seat - mySeat + 4) % 4}`;
}

const SHELL_VERTICAL_PADDING = 10 + 16;
const SHELL_HORIZONTAL_PADDING = 34 + 34;

const MOBILE_SHELL_HORIZONTAL_PADDING = 10 + 10;

const MAX_BOARD_SCALE = 1.7;

const MIN_BOARD_SCALE = 0.3;

const CORNER_RESERVE_WIDTH = 240 + 20 + 20;

const MOBILE_CORNER_RESERVE_WIDTH = 130 + 36;
const MOBILE_LANDSCAPE_RIGHT_RESERVE_WIDTH = 68;
const MOBILE_LANDSCAPE_LEFT_GAP = 24;
const MOBILE_LANDSCAPE_HAND_RIGHT_RESERVE_WIDTH = 24;
const MOBILE_LANDSCAPE_OPP_MAX_RATIO = 1.6;
const LANDSCAPE_HAND_GAP = 45;


const MOBILE_HAND_MIN_SCALE = 0.8;

const MOBILE_LANDSCAPE_HAND_MIN_SCALE = 1.3;

const PORTRAIT_GAP_BOOST_MAX = 140;

const MOBILE_LEGIBILITY_MIN_SCALE = 0.85;

const MOBILE_LEGIBILITY_MAX_RATIO = 1.8;

const MOBILE_HAND_ROW_TILES = 6;

function useBoardScale(
  scaleRef: RefObject<HTMLDivElement | null>,
  mounted: boolean,
  shellPadding: { width: number; height: number },
  chromeReserve: { width: number; height: number },
  handMinScale: number | null,
  handRowRef: RefObject<HTMLDivElement | null> | null,
  handFooterRef: RefObject<HTMLDivElement | null> | null,
  topBarRef: RefObject<HTMLDivElement | null> | null,
  enableLegibilityBoost: boolean,
  boardWidthRef: RefObject<HTMLDivElement | null> | null,
  landscapeRightReserve: number | null,
  oppListRef: RefObject<HTMLDivElement | null> | null,
): void {
  useEffect(() => {
    const update = () => {
      const el = scaleRef.current;
      if (!el) return;
      const topBarHeight = topBarRef?.current?.getBoundingClientRect().height ?? 0;
      const availableHeight = Math.max(
        1,
        (window.visualViewport?.height ?? window.innerHeight) - shellPadding.height - chromeReserve.height - topBarHeight,
      );
      const availableWidth = Math.max(
        1,
        (window.visualViewport?.width ?? window.innerWidth) - shellPadding.width - chromeReserve.width,
      );
      const widthEl = boardWidthRef?.current ?? el;
      const handFooterNaturalHeight = handFooterRef?.current?.offsetHeight ?? 0;
      const landscapeFullStackHeightTerm = boardWidthRef
        ? availableHeight / (widthEl.offsetTop + widthEl.offsetHeight + LANDSCAPE_HAND_GAP + handFooterNaturalHeight)
        : Infinity;
      let scale = Math.min(
        availableHeight / el.offsetHeight,
        availableWidth / widthEl.offsetWidth,
        landscapeFullStackHeightTerm,
      );
      scale = Math.max(scale, MIN_BOARD_SCALE);
      scale = Math.min(scale, MAX_BOARD_SCALE);
      document.documentElement.style.setProperty("--board-scale", String(scale));
      const landscapeHandTop = boardWidthRef ? widthEl.offsetTop + widthEl.offsetHeight + LANDSCAPE_HAND_GAP : null;
      if (landscapeHandTop !== null) {
        document.documentElement.style.setProperty("--landscape-hand-top", `${landscapeHandTop}px`);
      }
      let effectiveHandScale = handMinScale === null ? scale : Math.max(handMinScale, scale);
      const handEl = handRowRef?.current;
      const handFooterElForWidth = handFooterRef?.current;
      if (handEl && handEl.offsetWidth > 0) {
        if (landscapeRightReserve !== null && handFooterElForWidth) {
          const handStartLeft = handFooterElForWidth.getBoundingClientRect().left;
          const viewportWidthPx = window.visualViewport?.width ?? window.innerWidth;
          const maxHandRowWidth = Math.max(1, viewportWidthPx - landscapeRightReserve - handStartLeft);
          effectiveHandScale = Math.min(effectiveHandScale, maxHandRowWidth / handEl.offsetWidth);
        } else {
          effectiveHandScale = Math.min(effectiveHandScale, availableWidth / handEl.offsetWidth);
        }
      }
      const spareHeight =
        landscapeHandTop !== null
          ? Math.max(0, availableHeight - (landscapeHandTop + handFooterNaturalHeight) * scale)
          : Math.max(0, availableHeight - el.offsetHeight * scale);
      const handFooterEl = handFooterRef?.current;
      if (handFooterEl && handFooterEl.offsetHeight > 0) {
        effectiveHandScale = Math.min(effectiveHandScale, scale + spareHeight / handFooterEl.offsetHeight);
      }
      const handRatio = effectiveHandScale / scale;
      document.documentElement.style.setProperty("--hand-scale-ratio", String(handRatio));
      const handBoostHeight = handFooterEl ? handFooterEl.offsetHeight * Math.max(0, effectiveHandScale - scale) : 0;
      const remainingSpare = Math.max(0, spareHeight - handBoostHeight);
      const gapBoost = topBarRef ? Math.min(remainingSpare, PORTRAIT_GAP_BOOST_MAX) : 0;
      document.documentElement.style.setProperty("--portrait-gap-boost-top", `${gapBoost * 0.4}px`);
      document.documentElement.style.setProperty("--portrait-gap-boost-bottom", `${gapBoost * 0.6}px`);
      const legibilityRatio = enableLegibilityBoost
        ? Math.min(Math.max(MOBILE_LEGIBILITY_MIN_SCALE, scale) / scale, MOBILE_LEGIBILITY_MAX_RATIO)
        : 1;
      document.documentElement.style.setProperty("--mobile-legibility-boost", String(legibilityRatio));
      let oppScaleRatio = 1;
      const oppListEl = oppListRef?.current;
      const handFooterElForOpp = handFooterRef?.current;
      if (oppListEl && oppListEl.offsetWidth > 0 && oppListEl.offsetHeight > 0 && boardWidthRef) {
        const oppListRect = oppListEl.getBoundingClientRect();
        const viewportWidthPx = window.visualViewport?.width ?? window.innerWidth;
        const maxOppListWidth = Math.max(1, viewportWidthPx - MOBILE_LANDSCAPE_RIGHT_RESERVE_WIDTH - oppListRect.left);
        const widthAbsScale = maxOppListWidth / oppListEl.offsetWidth;
        const maxOppListHeight = handFooterElForOpp
          ? Math.max(1, handFooterElForOpp.getBoundingClientRect().top - oppListRect.top - 10)
          : Infinity;
        const heightAbsScale = maxOppListHeight / oppListEl.offsetHeight;
        const effectiveOppScale = Math.max(
          scale,
          Math.min(widthAbsScale, heightAbsScale, scale * MOBILE_LANDSCAPE_OPP_MAX_RATIO),
        );
        oppScaleRatio = effectiveOppScale / scale;
      }
      document.documentElement.style.setProperty("--opp-scale-ratio", String(oppScaleRatio));
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(document.documentElement);
    if (scaleRef.current) resizeObserver.observe(scaleRef.current);
    if (boardWidthRef?.current) resizeObserver.observe(boardWidthRef.current);
    if (topBarRef?.current) resizeObserver.observe(topBarRef.current);
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      resizeObserver.disconnect();
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, [
    scaleRef,
    mounted,
    shellPadding.width,
    shellPadding.height,
    chromeReserve.width,
    chromeReserve.height,
    handMinScale,
    handRowRef,
    handFooterRef,
    topBarRef,
    enableLegibilityBoost,
    boardWidthRef,
    landscapeRightReserve,
    oppListRef,
  ]);
}

function useCornerFit(
  ref: RefObject<HTMLDivElement | null>,
  mounted: boolean,
  topOffset: number,
  bottomMargin: number,
): void {
  useEffect(() => {
    if (!mounted) return;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const available = Math.max(1, window.innerHeight - topOffset - bottomMargin);
      const natural = el.offsetHeight;
      const scale = natural > 0 ? Math.min(1, available / natural) : 1;
      el.style.setProperty("--corner-fit-scale", String(scale));
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(document.documentElement);
    if (ref.current) resizeObserver.observe(ref.current);
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      resizeObserver.disconnect();
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, [ref, mounted, topOffset, bottomMargin]);
}

function useFitScale(ref: RefObject<HTMLDivElement | null>, mounted: boolean, margin: number): void {
  useEffect(() => {
    if (!mounted) return;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const availableWidth = Math.max(1, window.innerWidth - margin * 2);
      const availableHeight = Math.max(1, window.innerHeight - margin * 2);
      const scale = Math.min(1, availableWidth / el.offsetWidth, availableHeight / el.offsetHeight);
      el.style.setProperty("--fit-scale", String(scale));
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(document.documentElement);
    if (ref.current) resizeObserver.observe(ref.current);
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      resizeObserver.disconnect();
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, [ref, mounted, margin]);
}

const MOBILE_BREAKPOINT_QUERY = "(max-width: 840px), (max-device-height: 500px) and (pointer: coarse)";

function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_BREAKPOINT_QUERY);
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  return isMobile;
}

function usePortraitLayout(): boolean {
  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(orientation: portrait)").matches,
  );
  useEffect(() => {
    const mql = window.matchMedia("(orientation: portrait)");
    const update = () => setIsPortrait(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  return isPortrait;
}

function useFullscreen(): { isFullscreen: boolean; isSupported: boolean; toggleFullscreen: () => void } {
  const isSupported =
    typeof document !== "undefined" &&
    typeof document.documentElement.requestFullscreen === "function" &&
    document.fullscreenEnabled !== false;
  const [isFullscreen, setIsFullscreen] = useState(() => isSupported && document.fullscreenElement !== null);
  useEffect(() => {
    if (!isSupported) return;
    const resync = () => setIsFullscreen(document.fullscreenElement !== null);
    document.addEventListener("fullscreenchange", resync);
    document.addEventListener("visibilitychange", resync);
    return () => {
      document.removeEventListener("fullscreenchange", resync);
      document.removeEventListener("visibilitychange", resync);
    };
  }, [isSupported]);
  const togglePending = useRef(false);
  const toggleFullscreen = () => {
    if (!isSupported || togglePending.current) return;
    togglePending.current = true;
    const settle = () => {
      togglePending.current = false;
      setIsFullscreen(document.fullscreenElement !== null);
    };
    try {
      const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      action.then(settle, settle);
    } catch {
      settle();
    }
  };
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;" +
      "padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);" +
      "padding-left:env(safe-area-inset-left);padding-bottom:env(safe-area-inset-bottom);";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const root = document.documentElement.style;
    root.setProperty("--safe-top", cs.paddingTop || "0px");
    root.setProperty("--safe-right", cs.paddingRight || "0px");
    root.setProperty("--safe-left", cs.paddingLeft || "0px");
    root.setProperty("--safe-bottom", cs.paddingBottom || "0px");
    document.body.removeChild(probe);
  }, []);
  return { isFullscreen, isSupported, toggleFullscreen };
}

function useOrientationLock(): { isSupported: boolean; toggleOrientation: () => void } {
  const isSupported =
    typeof screen !== "undefined" &&
    typeof screen.orientation !== "undefined" &&
    typeof screen.orientation.lock === "function";
  const toggleOrientation = () => {
    if (!isSupported) return;
    const isLandscape = screen.orientation.type.startsWith("landscape");
    screen.orientation.lock(isLandscape ? "portrait" : "landscape").catch(() => {});
  };
  return { isSupported, toggleOrientation };
}

const FAN_VALUES: { name: string; fan: number }[] = [
  ...ENGINE_FAN_VALUES,
  { name: "Flower Hand", fan: 3 },
  { name: "Dragon Peng", fan: 1 },
];

const FAN_VALUES_SORTED = [...FAN_VALUES].sort((a, b) => a.fan - b.fan);

const LIMIT_HANDS = [...LIMIT_HAND_NAMES, "Eight Immortals"];

const SEASON_TILE_IDS: TileId[] = [34, 35, 36, 37];
const FLOWER_TILE_IDS: TileId[] = [38, 39, 40, 41];

const CAISHEN_TILE: TileId = parseTile("bai");

function t(...tokens: string[]): TileId[] {
  return tokens.map(parseTile);
}

const GENERIC_REST_OF_HAND = t("1w", "2w", "3w", "4t", "5t", "6t", "7o", "8o", "9o", "5w", "5w");

interface PatternInfo {
  tiles: TileId[];
  fillerTiles?: TileId[];
  description: string;
}

const PATTERN_INFO: Record<string, PatternInfo> = {
  "All One Suit": {
    tiles: t("1w", "2w", "3w", "4w", "5w", "6w", "7w", "8w", "9w", "2w", "2w", "2w", "8w", "8w"),
    description: "Every tile is the same suit — no honors at all.",
  },
  "Small Three Dragons": {
    tiles: t("zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai"),
    fillerTiles: t("1w", "2w", "3w", "4t", "5t", "6t"),
    description: "Two dragon pengs plus a pair of the third dragon.",
  },
  "All Pungs": {
    tiles: t("2w", "2w", "2w", "7o", "7o", "7o", "4w", "4w", "4w", "dong", "dong", "dong"),
    fillerTiles: t("9t", "9t"),
    description: "Every set is a peng or gang — no chows.",
  },
  "Mixed One Suit": {
    // Every tile is constrained (wan or honor, no other suit) — no filler.
    tiles: t("1w", "2w", "3w", "4w", "5w", "6w", "dong", "dong", "dong", "zhong", "zhong", "zhong", "7w", "7w"),
    description: "One suit plus honor tiles (winds and/or dragons).",
  },
  "Flower Hand": {
    tiles: [...SEASON_TILE_IDS, ...FLOWER_TILE_IDS.slice(0, 3)],
    description: "Holding 7 of the 8 flower/season tiles — an instant win.",
  },
  "Complete Seasons": {
    tiles: SEASON_TILE_IDS,
    description: "Collecting all four season tiles (春夏秋冬).",
  },
  "Complete Flowers": {
    tiles: FLOWER_TILE_IDS,
    description: "Collecting all four flower tiles (梅蘭菊竹).",
  },
  "Win by Kong": {
    tiles: t("6w", "6w", "6w", "6w"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "Self-drawing your winning tile as the replacement after declaring a gang.",
  },
  "Self-Pick": {
    tiles: [],
    description: "Winning by drawing your own winning tile, not by claiming a discard.",
  },
  "Robbing the Kong": {
    tiles: t("9t", "9t", "9t"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "Winning on the tile another player just used to upgrade a peng into a gang.",
  },
  "Win by Last Catch": {
    tiles: [],
    description: "Winning on the very last tile drawn or discarded from the wall.",
  },
  "Fully Concealed Hand": {
    tiles: [],
    description: "No melds were ever exposed — the whole hand stayed concealed until the win.",
  },
  "No Flowers": {
    tiles: [],
    description: "You drew zero flower/season tiles this hand (a house-rule bonus).",
  },
  Flower: {
    tiles: [SEASON_TILE_IDS[0]!],
    description:
      "Each season/flower tile is printed with a fixed number 1-4 (春/梅=1, 夏/蘭=2, 秋/菊=3, 冬/竹=4), matching seat order (East/South/West/North). Holding the one numbered for your own seat: 1 fan each. Any other number scores nothing on its own. All 4 seasons or all 4 flowers is a separate +2 fan bonus.",
  },
  "All Chow": {
    tiles: t("1w", "2w", "3w", "4t", "5t", "6t", "1o", "2o", "3o", "7o", "8o", "9o"),
    fillerTiles: t("5w", "5w"),
    description: "Every set is a chow (run) — no pengs or gangs.",
  },
  "Mixed Orphans": {
    tiles: t("1w", "1w", "1w", "9w", "9w", "9w", "zhong", "zhong", "zhong", "bei", "bei", "bei", "dong", "dong"),
    description: "Every set is a terminal (1/9) or honor tile — mixed suits allowed.",
  },
  "Dragon Peng": {
    tiles: t("zhong", "zhong", "zhong"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "A peng of any one dragon tile.",
  },
  "Seat Wind": {
    tiles: t("nan", "nan", "nan"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "A peng of the wind matching your own seat. Stacks with Prevalent Wind if it's also the round's wind.",
  },
  "Prevalent Wind": {
    tiles: t("dong", "dong", "dong"),
    fillerTiles: GENERIC_REST_OF_HAND,
    description: "A peng of the round's current prevailing wind. Stacks with Seat Wind if it's also your own.",
  },
  "Heavenly Hand": {
    tiles: [],
    description: "The dealer's hand is already complete after drawing their very first tile, before anyone has discarded.",
  },
  "Earthly Hand": {
    tiles: [],
    description: "A non-dealer wins by claiming the dealer's very first discard.",
  },
  "All Kongs": {
    tiles: t("3w", "3w", "3w", "3w", "7t", "7t", "7t", "7t", "2o", "2o", "2o", "2o", "dong", "dong", "dong", "dong"),
    fillerTiles: t("5o", "5o"),
    description: "Four gangs (kongs) in one hand.",
  },
  "All Terminals": {
    // Every tile is constrained (1 or 9 of any suit) — no filler.
    tiles: t("1w", "1w", "1w", "9w", "9w", "9w", "1t", "1t", "1t", "9t", "9t", "9t", "1o", "1o"),
    description: "Every tile is a terminal (1 or 9) — no honors, no middle ranks.",
  },
  "All Honors": {
    // Every tile is constrained (a wind or dragon) — no filler.
    tiles: t("dong", "dong", "dong", "zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai", "bai", "nan", "nan"),
    description: "Every tile is a wind or dragon — no suited tiles at all.",
  },
  "Nine Gates": {
    tiles: t("1w", "1w", "1w", "2w", "3w", "4w", "5w", "6w", "7w", "8w", "9w", "9w", "9w"),
    fillerTiles: t("5w"),
    description: "A concealed 1112345678999 in one suit, waiting on any tile 1-9 of it.",
  },
  "Kaan Kaan Hand": {
    tiles: t("4w", "4w", "4w", "7t", "7t", "7t", "2o", "2o", "2o", "dong", "dong", "dong"),
    fillerTiles: t("9w", "9w"),
    description: "Self-drawn, fully concealed, and every set is a peng — no gangs.",
  },
  "Great Three Dragons": {
    tiles: t("zhong", "zhong", "zhong", "fa", "fa", "fa", "bai", "bai", "bai"),
    fillerTiles: t("1w", "2w", "3w", "5t", "5t"),
    description: "Pengs of all three dragons.",
  },
  "Great Four Winds": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "bei", "bei", "bei"),
    fillerTiles: t("5o", "5o"),
    description: "Pengs of all four winds.",
  },
  "Small Four Winds": {
    tiles: t("dong", "dong", "dong", "nan", "nan", "nan", "xi", "xi", "xi", "bei", "bei"),
    fillerTiles: t("1w", "2w", "3w"),
    description: "Pengs of three winds plus a pair of the fourth.",
  },
  "Thirteen Orphans": {
    tiles: t("1w", "9w", "1t", "9t", "1o", "9o", "dong", "nan", "xi", "bei", "zhong", "fa", "bai"),
    fillerTiles: t("1w"),
    description: "One of every terminal and honor tile, plus a second copy of any one.",
  },
  "Win by Double Kong": {
    tiles: t("8t", "8t", "8t", "8t", "3o", "3o", "3o", "3o"),
    fillerTiles: t("1w", "2w", "3w", "dong", "dong", "dong", "9w", "9w"),
    description: "Self-drawing your winning tile as the replacement after a second consecutive gang.",
  },
  "Eight Immortals": {
    tiles: [...SEASON_TILE_IDS, ...FLOWER_TILE_IDS],
    description: "Holding all 8 flower/season tiles — an automatic win.",
  },
};

function maxHandTiles(ruleset: Ruleset): number {
  return ruleset === "wenzhou" ? 17 : 14;
}
const HAND_TILE_W = 56;
const HAND_TILE_H = 78;
const MOBILE_HAND_TILE_W = 65;
const MOBILE_HAND_TILE_H = 90;
const MOBILE_LANDSCAPE_HAND_TILE_W = 90;
const MOBILE_LANDSCAPE_HAND_TILE_H = 125;
const HAND_GAP = 5;
const HAND_PAD_X = 18;
const HAND_PAD_Y = 14;
const DRAWN_GAP = 10;

const PLAYER_MELD_TILE_W = 36;
const PLAYER_MELD_TILE_H = 49;

const FLASH_TILE_W = 72;
const FLASH_TILE_H = 98;
const MOBILE_FLASH_TILE_W = 100;
const MOBILE_FLASH_TILE_H = 136;
const MOBILE_LANDSCAPE_FLASH_TILE_W = 108;
const MOBILE_LANDSCAPE_FLASH_TILE_H = 147;
const FLASH_DURATION_MS = 700;


function TileLabelToggleButton({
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

function WindBadge({ seat, dealer }: { seat: Seat; dealer: Seat }) {
  const wind = seatWindOf(seat, dealer);
  const showTileLabels = useContext(TileLabelContext);
  return (
    <span className={`wind-badge${seat === dealer ? " wind-badge--dealer" : ""}`}>
      {WIND_GLYPH[wind]} {showTileLabels ? WIND_ENGLISH[wind] : WIND_PINYIN[wind]}
    </span>
  );
}

function TurnTimer({ deadlineAt }: { deadlineAt: number }) {
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, deadlineAt - Date.now()));
  useEffect(() => {
    const tick = () => setRemainingMs(Math.max(0, deadlineAt - Date.now()));
    tick();
    const interval = setInterval(tick, 200);
    return () => clearInterval(interval);
  }, [deadlineAt]);
  const seconds = Math.ceil(remainingMs / 1000);
  return (
    <div className={`turn-timer${seconds <= 5 ? " turn-timer--low" : ""}`}>
      {seconds}s
    </div>
  );
}

function concealedCount(player: PlayerState): number {
  let n = 0;
  for (let i = 0; i < player.concealed.length; i++) n += player.concealed[i]!;
  return n;
}

function Rotated({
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

function BackTile({ side, size }: { side: Side; size?: { w: number; h: number } }) {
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

function MeldGroup({
  melds,
  flowers = [],
  rotation,
  tileSize = { w: DISCARD_TILE_W, h: DISCARD_TILE_H },
  hoveredTile,
  setHoveredTile,
}: {
  melds: MeldedSet[];
  flowers?: TileId[];
  rotation: 0 | 90 | 180 | 270;
  tileSize?: { w: number; h: number };
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
}) {
  const rotClass =
    rotation === 180 ? " meld-row--rot180" : rotation === 90 ? " meld-row--rot90" : rotation === 270 ? " meld-row--rot270" : "";
  return (
    <div className={`meld-row${rotClass}`}>
      {melds.map((meld, i) => (
        <span className="meld" key={i}>
          {meld.tiles.map((tile, j) => (
            <Tile
              face={tileFace(tile)}
              w={tileSize.w}
              h={tileSize.h}
              key={j}
              highlight={hoveredTile === tile}
              dimmed={hoveredTile !== null && hoveredTile !== tile}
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
            highlight={hoveredTile === tile}
            dimmed={hoveredTile !== null && hoveredTile !== tile}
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
}: {
  side: Side;
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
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
    </div>
  );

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
    return (
      <div className="opp opp--top">
        {backs}
        <div className="opp-meld-reserve">
          <MeldGroup
            melds={player.melds}
            flowers={player.flowers}
            rotation={ROTATION[side]}
            hoveredTile={hoveredTile}
            setHoveredTile={setHoveredTile}
          />
        </div>
      </div>
    );
  }

  return (
    <div className={`opp opp--${side}`}>
      <div className={`opp-row${side === "right" ? " opp-row--end" : ""}`}>
        {side === "left" ? (
          <>
            <div className="opp-meld-box">
              <MeldGroup
                melds={player.melds}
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
                melds={player.melds}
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
          melds={player.melds}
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
  hideLastTile: TileId | null;
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
}) {
  return (
    <div className={`discard-cell discard-cell--${zone}`}>
      <Rotated width={DISCARD_LOCAL_W} height={DISCARD_LOCAL_H} rotation={ROTATION[zone]}>
        <div className="discard-grid" style={{ width: DISCARD_LOCAL_W, height: DISCARD_LOCAL_H }}>
          {tiles.map((tile, i) => {
            if (i === tiles.length - 1 && tile === hideLastTile) return null;
            const { x, y } = discardTilePosition(i);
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

function gangActionTiles(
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
    const restrictToReal = game.wenzhouRules?.noWildcardClaims ?? false;
    const added = spendForIdentity(human.concealed, action.tile, 1, game.jokerTile, restrictToReal)?.[0];
    return [...existing, added ?? action.tile];
  }
  const spent = spendForIdentity(human.concealed, action.tile, 4, game.jokerTile);
  return spent ?? [action.tile, action.tile, action.tile, action.tile];
}

function ActionOverlay({
  canZimo,
  zimoFan,
  canFlowerWin,
  gangActions,
  gangTiles,
  myClaim,
  claimActions,
  claimButtonLabel,
  claimType,
  passAction,
  canMaidi,
  canDingdi,
  dispatch,
}: {
  canZimo: boolean;
  zimoFan: number | "limit" | null;
  canFlowerWin: boolean;
  gangActions: Action[];
  gangTiles: TileId[][];
  myClaim: boolean;
  claimActions: Action[];
  claimButtonLabel: string;
  claimType: ClaimType | undefined;
  passAction: Action | undefined;
  canMaidi: boolean;
  canDingdi: boolean;
  dispatch: (action: Action) => void;
}) {
  return (
    <div className="action-overlay">
      <div className="action-overlay-card">
        {canMaidi && (
          <>
            <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => dispatch({ type: "maidi" })}>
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
            <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => dispatch({ type: "dingdi" })}>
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
                <Tile face={tileFace(tile)} w={22} h={30} key={j} />
              ))}
            </button>
          ) : null,
        )}
        {myClaim && claimType === "hu" && (
          <button type="button" className="btn-pixel" onClick={() => claimActions[0] && dispatch(claimActions[0])}>
            {claimButtonLabel}
          </button>
        )}
        {myClaim &&
          claimType !== "hu" &&
          claimActions.map((action, i) =>
            action.type === "claim" ? (
              <button type="button" className="btn-pixel claim-option" key={i} onClick={() => dispatch(action)}>
                {action.meld.map((tile, j) => (
                  <Tile face={tileFace(tile)} w={22} h={30} key={j} />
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
    </div>
  );
}

function DiscardFlash({
  zone,
  tile,
  dx,
  dy,
  flashW,
  flashH,
}: {
  zone: Side;
  tile: TileId;
  dx: number;
  dy: number;
  flashW: number;
  flashH: number;
}) {
  return (
    <div className={`discard-cell discard-cell--${zone} discard-flash`}>
      <div
        className="discard-flash-tile"
        style={
          {
            "--flash-dx": `${dx}px`,
            "--flash-dy": `${dy}px`,
            "--flash-rot": `${FLASH_ROTATION[zone]}deg`,
            "--flash-landing-scale": String(DISCARD_TILE_W / flashW),
            animationDuration: `${FLASH_DURATION_MS}ms`,
          } as CSSProperties
        }
      >
        <Tile face={tileFace(tile)} w={flashW} h={flashH} />
      </div>
    </div>
  );
}

const PATTERN_FILLER_STYLE: CSSProperties = { filter: "grayscale(1) brightness(0.6)", opacity: 0.7 };

function useTooltipFit(
  ref: RefObject<HTMLDivElement | null>,
  flippable: boolean,
): { flipped: boolean; shiftX: number } {
  const [flipped, setFlipped] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    if (flippable) {
      let boundaryBottom = window.innerHeight;
      let node = el.parentElement;
      while (node) {
        const style = getComputedStyle(node);
        if (style.overflowY === "auto" || style.overflowY === "scroll") {
          boundaryBottom = Math.min(boundaryBottom, node.getBoundingClientRect().bottom);
          break;
        }
        node = node.parentElement;
      }
      if (rect.bottom > boundaryBottom - margin) setFlipped(true);
    }
    if (rect.left < margin) setShiftX(margin - rect.left);
    else if (rect.right > window.innerWidth - margin) setShiftX(window.innerWidth - margin - rect.right);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { flipped, shiftX };
}

function PatternTooltip({
  tiles,
  fillerTiles = [],
  description,
  placement = "left",
}: PatternInfo & { placement?: "left" | "below" | "below-center" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { flipped, shiftX } = useTooltipFit(ref, placement === "below" || placement === "below-center");
  const effectivePlacement = flipped
    ? placement === "below"
      ? "above"
      : "above-center"
    : placement;
  const placementClass =
    effectivePlacement === "below"
      ? " pattern-tooltip--below"
      : effectivePlacement === "below-center"
        ? " pattern-tooltip--below-center"
        : effectivePlacement === "above"
          ? " pattern-tooltip--above"
          : effectivePlacement === "above-center"
            ? " pattern-tooltip--above-center"
            : "";
  return (
    <div
      ref={ref}
      className={`pattern-tooltip${placementClass}`}
      style={shiftX ? { marginLeft: shiftX } : undefined}
    >
      {tiles.length > 0 && (
        <div className="pattern-tooltip-tiles">
          {tiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={22} h={30} key={`t${i}`} />
          ))}
          {fillerTiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={22} h={30} key={`f${i}`} style={PATTERN_FILLER_STYLE} />
          ))}
        </div>
      )}
      <p className="pattern-tooltip-desc">{description}</p>
    </div>
  );
}

function InlinePatternDetail({
  tiles,
  fillerTiles = [],
  description,
  onToggle,
}: PatternInfo & { onToggle: () => void }) {
  return (
    <li className="rules-row-detail" onClick={onToggle}>
      {tiles.length > 0 && (
        <div className="pattern-tooltip-tiles">
          {tiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={22} h={30} key={`t${i}`} />
          ))}
          {fillerTiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={22} h={30} key={`f${i}`} style={PATTERN_FILLER_STYLE} />
          ))}
        </div>
      )}
      <p className="pattern-tooltip-desc">{description}</p>
    </li>
  );
}

function WaitsTooltip({ waits }: { waits: WaitInfo[] }) {
  const sorted = [...waits].sort((a, b) => a.tile - b.tile);
  return (
    <div className="pattern-tooltip pattern-tooltip--above-center">
      <p className="pattern-tooltip-desc waits-tooltip-title">Waiting on</p>
      <div className="waits-tooltip-rows">
        {sorted.map((wait) => (
          <div className="waits-tooltip-row" key={wait.tile}>
            <Tile face={tileFace(wait.tile)} w={22} h={30} />
            <span className="waits-tooltip-remaining">×{wait.remaining} left</span>
            <span className="waits-tooltip-fan">
              {wait.fan === null ? "—" : wait.fan === "limit" ? "LIMIT" : `${wait.fan} fan`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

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

function RoomCodeDisplay({ roomCode, autoCopy }: { roomCode: string; autoCopy: boolean }) {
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

  return (
    <button type="button" className="brand-sub brand-sub--copy" onClick={copy}>
      <span className="brand-sub-copy-code">ROOM {roomCode}</span>
      <span className="brand-sub-copy-hint">{copied ? "copied!" : "copy invite"}</span>
    </button>
  );
}

const AMBIENT_TILE_W = 30;
const AMBIENT_TILE_H = 42;
const AMBIENT_COVER_MARGIN = 3;
const AMBIENT_COVER_MARGIN_BOTTOM = 16;
const AMBIENT_COVER_W = AMBIENT_TILE_W + AMBIENT_COVER_MARGIN * 2;
const AMBIENT_COVER_H = AMBIENT_TILE_H + AMBIENT_COVER_MARGIN + AMBIENT_COVER_MARGIN_BOTTOM;
const AMBIENT_GRID_COLS = Math.round(AMBIENT_COVER_W / 3);
const AMBIENT_GRID_ROWS = Math.round(AMBIENT_COVER_H / 3);
const AMBIENT_CELL_W = AMBIENT_COVER_W / AMBIENT_GRID_COLS;
const AMBIENT_CELL_H = AMBIENT_COVER_H / AMBIENT_GRID_ROWS;
const AMBIENT_CELLS = Array.from({ length: AMBIENT_GRID_COLS * AMBIENT_GRID_ROWS }, (_, i) => ({
  x: (i % AMBIENT_GRID_COLS) * AMBIENT_CELL_W,
  y: Math.floor(i / AMBIENT_GRID_COLS) * AMBIENT_CELL_H,
}));
const AMBIENT_CELL_TRANSITION_MS = 500;
const AMBIENT_ASSEMBLE_RANGE: [number, number] = [1200, 2600];
const AMBIENT_HOLD_RANGE: [number, number] = [3500, 9000];
const AMBIENT_DISASSEMBLE_RANGE: [number, number] = [1200, 2600];
const AMBIENT_GAP_RANGE: [number, number] = [800, 6000];

function randomAmbientTile(): TileId {
  return Math.floor(Math.random() * 42);
}

function randomCellDelays(maxMs: number): number[] {
  return AMBIENT_CELLS.map(() => Math.random() * maxMs);
}

function randomPhaseMs([min, max]: [number, number]): number {
  return min + Math.random() * (max - min);
}

interface AmbientSlot {
  leftMin: number;
  leftMax: number;
  topMin: number;
  topMax: number;
}

const AMBIENT_SLOT_COLS = 3;
const AMBIENT_SLOT_ROWS = 3;
const AMBIENT_SLOT_MARGIN = 3;
const AMBIENT_SLOTS: AmbientSlot[] = Array.from({ length: AMBIENT_SLOT_COLS * AMBIENT_SLOT_ROWS }, (_, i) => {
  const col = i % AMBIENT_SLOT_COLS;
  const row = Math.floor(i / AMBIENT_SLOT_COLS);
  const colW = 100 / AMBIENT_SLOT_COLS;
  const rowH = 100 / AMBIENT_SLOT_ROWS;
  return {
    leftMin: col * colW + AMBIENT_SLOT_MARGIN,
    leftMax: (col + 1) * colW - AMBIENT_SLOT_MARGIN,
    topMin: row * rowH + AMBIENT_SLOT_MARGIN,
    topMax: (row + 1) * rowH - AMBIENT_SLOT_MARGIN,
  };
});

function randomPosInSlot(slot: AmbientSlot): { left: number; top: number } {
  return {
    left: slot.leftMin + Math.random() * (slot.leftMax - slot.leftMin),
    top: slot.topMin + Math.random() * (slot.topMax - slot.topMin),
  };
}

const AMBIENT_FORCED_DESPAWN_MS = 150;

function AmbientTile({
  slot,
  forceDespawn,
  checkOverlap,
}: {
  slot: AmbientSlot;
  forceDespawn: boolean;
  checkOverlap: (pos: { left: number; top: number }) => boolean;
}) {
  const [phase, setPhase] = useState<"in" | "hold" | "out" | "gap">("gap");
  const [tile, setTile] = useState<TileId>(randomAmbientTile);
  const [pos, setPos] = useState(() => randomPosInSlot(slot));
  const [delays, setDelays] = useState(() => randomCellDelays(AMBIENT_ASSEMBLE_RANGE[1]));
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const checkOverlapRef = useRef(checkOverlap);
  checkOverlapRef.current = checkOverlap;

  useEffect(() => {
    let cancelled = false;
    const after = (ms: number, fn: () => void) => {
      timersRef.current.push(
        setTimeout(() => {
          if (!cancelled) fn();
        }, ms),
      );
    };

    function pickPos(): { left: number; top: number } | null {
      for (let i = 0; i < 15; i++) {
        const candidate = randomPosInSlot(slot);
        if (!checkOverlapRef.current(candidate)) return candidate;
      }
      return null;
    }

    function startCycle() {
      const nextPos = pickPos();
      if (!nextPos) {
        after(500, startCycle);
        return;
      }
      setTile(randomAmbientTile());
      setPos(nextPos);
      const assembleMs = randomPhaseMs(AMBIENT_ASSEMBLE_RANGE);
      setDelays(randomCellDelays(assembleMs));
      setPhase("in");

      const holdAt = assembleMs + AMBIENT_CELL_TRANSITION_MS;
      after(holdAt, () => setPhase("hold"));

      const outAt = holdAt + randomPhaseMs(AMBIENT_HOLD_RANGE);
      const disassembleMs = randomPhaseMs(AMBIENT_DISASSEMBLE_RANGE);
      after(outAt, () => {
        setDelays(randomCellDelays(disassembleMs));
        setPhase("out");
      });

      const gapAt = outAt + disassembleMs + AMBIENT_CELL_TRANSITION_MS;
      after(gapAt, () => setPhase("gap"));

      after(gapAt + randomPhaseMs(AMBIENT_GAP_RANGE), startCycle);
    }
    after(randomPhaseMs(AMBIENT_GAP_RANGE), startCycle);

    return () => {
      cancelled = true;
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
    };
  }, [slot]);

  useEffect(() => {
    if (!forceDespawn) return;
    if (phaseRef.current !== "in" && phaseRef.current !== "hold") return;
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
    setDelays(randomCellDelays(AMBIENT_FORCED_DESPAWN_MS));
    setPhase("out");
    timersRef.current.push(
      setTimeout(() => setPhase("gap"), AMBIENT_FORCED_DESPAWN_MS + AMBIENT_CELL_TRANSITION_MS),
    );
  }, [forceDespawn]);

  const revealed = phase === "in" || phase === "hold";

  return (
    <div className="ambient-tile" style={{ left: `${pos.left}%`, top: `${pos.top}%` }}>
      <div className="ambient-tile-face">
        <Tile face={tileFace(tile)} w={AMBIENT_TILE_W} h={AMBIENT_TILE_H} />
      </div>
      <div
        className="ambient-tile-grid"
        style={{
          left: -AMBIENT_COVER_MARGIN,
          top: -AMBIENT_COVER_MARGIN,
          width: AMBIENT_COVER_W,
          height: AMBIENT_COVER_H,
        }}
      >
        {AMBIENT_CELLS.map((cell, i) => (
          <div
            key={i}
            className="ambient-tile-cell"
            style={{
              left: cell.x,
              top: cell.y,
              width: AMBIENT_CELL_W,
              height: AMBIENT_CELL_H,
              opacity: revealed ? 0 : 1,
              transitionDelay: `${delays[i]}ms`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function AmbientTileLayer({
  forceDespawn = false,
  avoidRef,
}: {
  forceDespawn?: boolean;
  avoidRef?: RefObject<HTMLElement | null>;
}) {
  const layerRef = useRef<HTMLDivElement>(null);
  const checkOverlap = (pos: { left: number; top: number }): boolean => {
    const layerEl = layerRef.current;
    const avoidEl = avoidRef?.current;
    if (!layerEl || !avoidEl) return false;
    const layerRect = layerEl.getBoundingClientRect();
    const avoidRect = avoidEl.getBoundingClientRect();
    if (layerRect.width === 0 || layerRect.height === 0) return false;
    const tileLeft = layerRect.left + (pos.left / 100) * layerRect.width - AMBIENT_COVER_MARGIN;
    const tileTop = layerRect.top + (pos.top / 100) * layerRect.height - AMBIENT_COVER_MARGIN;
    const tileRight = tileLeft + AMBIENT_COVER_W;
    const tileBottom = tileTop + AMBIENT_COVER_H;
    return tileLeft < avoidRect.right && tileRight > avoidRect.left && tileTop < avoidRect.bottom && tileBottom > avoidRect.top;
  };

  return (
    <div className="ambient-layer" ref={layerRef}>
      {AMBIENT_SLOTS.map((slot, i) => (
        <AmbientTile key={i} slot={slot} forceDespawn={forceDespawn} checkOverlap={checkOverlap} />
      ))}
    </div>
  );
}

const LAST_NAME_KEY = "mahjong-last-name";

function OnlineLobby({
  online,
  onBack,
  onStartGame,
  initialJoinCode,
  resumeEvenIfSolo,
}: {
  online: ReturnType<typeof useMultiplayerGame>;
  onBack: () => void;
  onStartGame: () => void;
  initialJoinCode: string | null;
  resumeEvenIfSolo: boolean;
}) {
  const [name, setName] = useState(() => localStorage.getItem(LAST_NAME_KEY) ?? "");
  const [joinCode, setJoinCode] = useState(initialJoinCode ?? "");
  const [nameError, setNameError] = useState(false);
  const [codeError, setCodeError] = useState(false);
  const { roomCode, mySeat, lobbySeats, error, config, setConfig, hasStoredSession, reconnect } = online;

  const setNameChecked = (value: string) => {
    setName(value);
    setNameError(false);
    localStorage.setItem(LAST_NAME_KEY, value);
  };

  useEffect(() => {
    if (hasStoredSession) reconnect({ resumeEvenIfSolo });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (roomCode === null) {
    return (
      <div className={`setup-card${initialJoinCode ? "" : " setup-card--wide"}`}>
            <div className="setup-name-section">
              <div className="rules-title">Your name</div>
              <input
                className={`setup-select${nameError ? " setup-select--error" : ""}`}
                value={name}
                maxLength={16}
                onChange={(e) => setNameChecked(e.target.value)}
              />
            </div>
            {initialJoinCode ? (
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
        <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onBack}>
          Back
        </button>
      </div>
    );
  }

  const isHost = mySeat === 0;
  return (
    <div className="setup-card setup-card--settings">
      <ul className="rules-list">
        {lobbySeats.map((seat, i) => (
          <li className="rules-row" key={i}>
            <span className="rules-name">
              {i === mySeat ? (seat?.name ?? "YOU") : (seat?.name ?? "— empty (bot) —")}
            </span>
            <span className="rules-fan">{seat && !seat.connected ? "disconnected" : ""}</span>
          </li>
        ))}
      </ul>
      {isHost ? (
        <>
          <MatchConfigFields config={config} setConfig={setConfig} isOnline />
          <button type="button" className="btn-pixel" onClick={onStartGame}>
            Start game
          </button>
        </>
      ) : (
        <p>Waiting for the host to start the game…</p>
      )}
      {error && <p className="setup-error">{error}</p>}
      <button type="button" className="btn-pixel btn-pixel--ghost" onClick={online.newGame}>
        Leave room
      </button>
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
}: {
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  onNext: () => void;
  onNewGame: () => void;
  gameOver: boolean;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  useFitScale(cardRef, true, 16);
  const settlement = settleScore(game);
  const finalStandings = gameOver && (
    <div className="win-score">
      <div className="win-fan">Final results</div>
      <ul>
        {[...game.scores]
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
                    <Tile face={tileFace(tile)} w={24} h={34} key={i} />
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
  const counts = fullHandCounts(game.players[game.winner]!);
  if (game.winnerType === "hu" && game.winningTile !== null) counts[game.winningTile]!++;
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
      <div className="win-card" ref={cardRef}>
        <h2>
          {seatDisplayName(game.winner, mySeat, lobbySeats)} won by {game.winnerType === "hu" ? "hu" : "zimo"}
        </h2>
        <div className="win-hand">
          {tilesFromCounts(counts).map((tile, i) => (
            <Tile face={tileFace(tile)} w={30} h={42} key={i} />
          ))}
        </div>
        {score && (
          <div className="win-score">
            <div className="win-fan">
              Fan: {String(score.fan)}
              {settlement && <> · {settlement.points} points</>}
            </div>
            <ul>
              {score.entries.map((e, i) => (
                <li key={i}>
                  {e.name} <span className="win-val">{String(e.fan)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!gameOver && wenzhouTally}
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
const MIN_FAN_DEFAULT = 3;
const GAME_LENGTH_DEFAULT_INDEX = gameLengthIndex(4);

const SLIDER_THUMB_WIDTH = 14;

const SLIDER_VALUE_WIDTH = "58px";

const LONG_PRESS_MS = 350;
const LONG_PRESS_MOVE_PX = 8;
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

const SETTING_INFO: Record<string, PatternInfo> = {
  minFan: {
    tiles: [],
    description: "Minimum fan needed to declare a win. 3 is the standard Hong Kong old-style threshold.",
  },
  flowers: {
    tiles: [SEASON_TILE_IDS[0]!, FLOWER_TILE_IDS[0]!],
    description:
      "Adds the 8 flower/season tiles (春夏秋冬 梅蘭菊竹), each numbered 1-4 in that fixed printed order. The one numbered for your own seat (East/South/West/North = 1-4) scores 1 fan; any other number scores nothing. All 4 seasons or all 4 flowers is a separate +2 fan bonus.",
  },
  noFlowersBonus: {
    tiles: [],
    description: "House rule: +1 fan for winning without drawing any flower/season tile. Requires Flowers on.",
  },
  gameLength: {
    tiles: [],
    description:
      "Wind rounds in the match, 4 dealer terms each — not 4 hands each, since a dealer keeps dealing on their own win or a draw. 4 rounds (16 terms) is a traditional full game. Endless deals forever, no final standings.",
  },
  consecutiveDealerBonus: {
    tiles: t("dong", "dong", "dong"),
    description: "House rule (連莊): +1 fan per hand the dealer has already retained the deal in a row.",
  },
  timersEnabled: {
    tiles: [],
    description: "Turns the time bank on or off. Off means no decision deadline at all — take as long as you want.",
  },
  timeBank: {
    tiles: [],
    description:
      "Each seat's total decision time for the hand, like a chess clock — not a per-turn limit. Resets to full at the start of every hand.",
  },
  timeBankIncrement: {
    tiles: [],
    description: "Time added back to a seat's bank after each of their decisions, on time or not.",
  },
  wenzhouSimplified: {
    tiles: [],
    description:
      "This engine's own default: every canonical rule below off. Turning it off switches every rule on at once — each still toggles independently either way.",
  },
  niuPairRestriction: {
    tiles: [],
    description: "牛 (Niu): you can't claim a discard to win if a wildcard completes the pair — must self-draw instead.",
  },
  deadWall: {
    tiles: [],
    description: "留牌 (Pi Shan): the last 16 tiles (8 stacks) are set aside — an exhaustive draw once the rest run out, instead of playing through the whole wall.",
  },
  noDiscardingWildcards: {
    tiles: [],
    description: "A wildcard can never be discarded — unless it's the only tile left in hand to discard at all.",
  },
  noWildcardClaims: {
    tiles: [],
    description:
      "A held wildcard can only complete your own concealed hand, never fund a peng/chi/gang claimed off someone else's discard, or upgrade an exposed peng to a gang.",
  },
  discardPriority: {
    tiles: [],
    description: "Honor tiles (winds/dragons) must be discarded before any suited tile while you still hold one.",
  },
  threeWildcardAutowin: {
    tiles: [],
    description: "Holding 3 physical wildcards in hand at once is an immediate win.",
  },
  scoringTiers: {
    tiles: [],
    description:
      "记盘 (Ji Pan): replaces flat win-count scoring with Soft(1x)/Hard(2x)/Double-Limit(4x) hand multipliers on a dealer-progression base stake (2→4→6→8). Also changes dealer retention: an exhaustive draw with any exposed gang no longer keeps the dealer. Caishen Qian, San Bei, and Maidi/Dingdi all need this on to do anything.",
  },
  caishenQian: {
    tiles: [],
    description:
      "财神钱: every seat holding a physical wildcard collects held × base stake from each other seat once the hand ends, doubled on a Double-Limit win. Needs Scoring Tiers on.",
  },
  maidiDingdi: {
    tiles: [],
    description:
      "买底/顶底: before each hand, the dealer may raise the base stake by one step; any non-dealer may counter, collecting that same step from the dealer if the dealer doesn't win. Needs Scoring Tiers on.",
  },
  sanBei: {
    tiles: [],
    description:
      "三背: feed the dealer 3 consecutive peng/gang claims off your own discards and you're on the hook — if the dealer then wins, you alone cover what every non-dealer combined would have owed. Needs Scoring Tiers on.",
  },
};

const WENZHOU_RULE_ROWS_LEFT: { key: keyof Omit<WenzhouRules, "simplified">; label: string }[] = [
  { key: "niuPairRestriction", label: "Pair restriction (牛)" },
  { key: "deadWall", label: "Dead wall (留牌)" },
  { key: "noDiscardingWildcards", label: "No discarding wildcards" },
];
const WENZHOU_RULE_ROWS_RIGHT: { key: keyof Omit<WenzhouRules, "simplified">; label: string }[] = [
  { key: "noWildcardClaims", label: "No wildcard claims" },
  { key: "discardPriority", label: "Discard priority (honors first)" },
  { key: "threeWildcardAutowin", label: "3-wildcard autowin" },
  { key: "scoringTiers", label: "Scoring tiers (记盘)" },
  { key: "caishenQian", label: "Caishen Qian (财神钱)" },
  { key: "maidiDingdi", label: "Maidi / Dingdi (买底/顶底)" },
  { key: "sanBei", label: "San Bei (三背)" },
];
const WENZHOU_RULE_ROWS = [...WENZHOU_RULE_ROWS_LEFT, ...WENZHOU_RULE_ROWS_RIGHT];

const WENZHOU_RULE_GROUPS: {
  groupKey: string;
  title: string;
  rules: { key: keyof Omit<WenzhouRules, "simplified">; label: string; description: string }[];
}[] = [
  {
    groupKey: "wildcards",
    title: "WILDCARD RULES",
    rules: [
      {
        key: "noDiscardingWildcards",
        label: "No discarding wildcards",
        description: "A wildcard can't be discarded — unless it's the only tile left in your hand to discard.",
      },
      {
        key: "noWildcardClaims",
        label: "No wildcard claims",
        description:
          "A held wildcard can only complete your own concealed hand — never a peng/chi/gang claimed off someone else's discard, or an upgrade from peng to gang.",
      },
      {
        key: "threeWildcardAutowin",
        label: "3-wildcard autowin",
        description: "Holding 3 physical wildcards in hand at once is an immediate win.",
      },
    ],
  },
  {
    groupKey: "handAndWall",
    title: "HAND & WALL",
    rules: [
      {
        key: "niuPairRestriction",
        label: "Pair restriction (牛)",
        description:
          "You can't claim a discard to win if a wildcard completes the pair — that only wins on a self-draw.",
      },
      {
        key: "deadWall",
        label: "Dead wall (留牌)",
        description: "The wall's last 16 tiles (8 stacks) are set aside. Once the rest run out, the hand is a draw.",
      },
      {
        key: "discardPriority",
        label: "Discard priority",
        description: "While you hold any wind or dragon tile, you must discard one of those before a numbered tile.",
      },
    ],
  },
  {
    groupKey: "scoring",
    title: "SCORING",
    rules: [
      {
        key: "scoringTiers",
        label: "Scoring tiers (记盘)",
        description:
          "Wins score Soft (1×), Hard (2×), or Double-Limit (4×) on a base stake that rises 2→4→6→8 the longer the dealer keeps the deal, capped at 8.",
      },
      {
        key: "caishenQian",
        label: "Caishen Qian (财神钱)",
        description:
          "Whoever holds a wildcard at the end of the hand collects (wildcards held × base stake) from every other seat, doubled on a Double-Limit win.",
      },
    ],
  },
  {
    groupKey: "betting",
    title: "BETTING & PENALTIES",
    rules: [
      {
        key: "maidiDingdi",
        label: "Maidi / Dingdi (买底/顶底)",
        description:
          "Before each hand, the dealer may raise the base stake by one step. Any non-dealer may counter, collecting that same step from the dealer if the dealer doesn't win.",
      },
      {
        key: "sanBei",
        label: "San Bei (三背)",
        description:
          "Feed the dealer 3 consecutive peng/gang claims off your own discards and you're on the hook — if the dealer then wins, you alone cover what every non-dealer combined would have owed.",
      },
    ],
  },
];

const TIME_BANK_MIN = 5;
const TIME_BANK_MAX = 60;
const TIME_BANK_STEP = 5;
const TIME_BANK_DEFAULT = 20;
const TIME_BANK_INCREMENT_MAX = 10;
const TIME_BANK_INCREMENT_DEFAULT = 3;
const TIME_BANK_DEFAULT_WENZHOU = 30;
const TIME_BANK_INCREMENT_DEFAULT_WENZHOU = 5;

function summarizeConfig(config: MatchConfig, isOnline?: boolean): string {
  const parts: string[] = [];
  if (config.ruleset === "hongkong") {
    if (config.minFan !== MIN_FAN_DEFAULT) parts.push(`min fan ${config.minFan}`);
    if (!config.useFlowers) parts.push("no flowers");
    if (config.useFlowers && config.noFlowersBonus) parts.push("no-flowers bonus");
    if (config.consecutiveDealerBonus) parts.push("連莊 bonus");
  } else {
    const active = WENZHOU_RULE_ROWS.filter((row) => config.wenzhouRules[row.key]).length;
    if (active === WENZHOU_RULE_ROWS.length) parts.push("canonical rules");
    else if (active > 0) parts.push(`${active}/${WENZHOU_RULE_ROWS.length} canonical rules`);
  }
  const lengthIndex = gameLengthIndex(config.gameLengthRounds);
  if (lengthIndex !== GAME_LENGTH_DEFAULT_INDEX) parts.push(GAME_LENGTH_OPTIONS[lengthIndex]!.label.toLowerCase());
  if (isOnline) {
    if (!config.timersEnabled) {
      parts.push("no timer");
    } else {
      const bankDefault = config.ruleset === "wenzhou" ? TIME_BANK_DEFAULT_WENZHOU : TIME_BANK_DEFAULT;
      const incrementDefault =
        config.ruleset === "wenzhou" ? TIME_BANK_INCREMENT_DEFAULT_WENZHOU : TIME_BANK_INCREMENT_DEFAULT;
      if (config.timeBankSeconds !== bankDefault) parts.push(`${config.timeBankSeconds}s bank`);
      if (config.timeBankIncrementSeconds !== incrementDefault) {
        parts.push(`+${config.timeBankIncrementSeconds}s/turn`);
      }
    }
  }
  return parts.length > 0 ? parts.join(" · ") : "default settings";
}

function MatchConfigFields({
  config,
  setConfig,
  isOnline,
}: {
  config: MatchConfig;
  setConfig: (config: MatchConfig) => void;
  isOnline?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const isMobile = useIsMobile();
  const isWenzhou = config.ruleset === "wenzhou";
  const defaultTimeBankSeconds = isWenzhou ? TIME_BANK_DEFAULT_WENZHOU : TIME_BANK_DEFAULT;
  const defaultTimeBankIncrementSeconds = isWenzhou
    ? TIME_BANK_INCREMENT_DEFAULT_WENZHOU
    : TIME_BANK_INCREMENT_DEFAULT;
  const resetToDefaults = () => {
    setConfig({
      ...config,
      minFan: MIN_FAN_DEFAULT,
      gameLengthRounds: GAME_LENGTH_OPTIONS[GAME_LENGTH_DEFAULT_INDEX]!.value,
      useFlowers: true,
      noFlowersBonus: false,
      consecutiveDealerBonus: false,
      wenzhouRules: SIMPLIFIED_WENZHOU_RULES,
      timersEnabled: true,
      timeBankSeconds: defaultTimeBankSeconds,
      timeBankIncrementSeconds: defaultTimeBankIncrementSeconds,
    });
  };
  const isAtDefaults = summarizeConfig(config, isOnline) === "default settings";
  const [hovered, setHovered] = useState<string | null>(null);
  const tip = (key: string) =>
    hovered === key && SETTING_INFO[key] ? <PatternTooltip {...SETTING_INFO[key]} placement="below" /> : null;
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
    const disabled = needsScoringTiers && !config.wenzhouRules.scoringTiers;
    return (
      <label
        key={key}
        className="setup-field setup-field--check"
        {...rowTip(key)}
      >
        <input
          type="checkbox"
          checked={config.wenzhouRules[key]}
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
          {!isHongKong && (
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
            </>
          )}
          {!isHongKong && WENZHOU_RULE_ROWS_RIGHT.map(wenzhouRuleRow)}
        </div>
    </div>
  );

  if (isMobile) {
    return createPortal(
      <div className="win-overlay" onClick={() => setExpanded(false)}>
        <div className="info-card" onClick={(e) => e.stopPropagation()}>
          <div className="info-card-header">
            <span className="info-card-title">Settings</span>
            <button type="button" className="info-close" onClick={() => setExpanded(false)} aria-label="Close">
              <span className="info-close-x" />
            </button>
          </div>
          <div className="info-card-body">{columns}</div>
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div className="setup-config-expanded">
      {columns}
      <button type="button" className="btn-pixel btn-pixel--ghost btn-pixel--sm" onClick={() => setExpanded(false)}>
        Done
      </button>
    </div>
  );
}

const START_TILE_DESPAWN_MS = 680;
const START_SWEEP_MS = 300;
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
    blurb: "The competitive international ruleset. 81 scoring patterns. Coming soon.",
    disabled: true,
  },
];

function toEngineRuleset(id: RulesetId): Ruleset {
  return id === "wenzhou" ? "wenzhou" : "hongkong";
}

const ABOUT_SUB_TOPICS: { key: string; title: string; content: () => ReactNode }[] = [
  {
    key: "credits",
    title: "Credits",
    content: () => (
      <>
        <p className="about-credit">
          Tile art: suits, winds, and dragons from{" "}
          <a href="https://github.com/fluffystuff/riichi-mahjong-tiles" target="_blank" rel="noreferrer">
            FluffyStuff/riichi-mahjong-tiles
          </a>{" "}
          (public domain, CC0).
        </p>
        <p className="about-credit">
          Flowers and seasons: from{" "}
          <a href="https://demching.itch.io/mahjong" target="_blank" rel="noreferrer">
            Cangjie6 (Dewclouds)
          </a>
          , CC BY-SA 4.0.
        </p>
      </>
    ),
  },
  {
    key: "privacy",
    title: "Privacy Policy",
    content: () => (
      <>
        <p className="about-credit">No accounts. Solo games run entirely on your device and never send anything anywhere.</p>
        <p className="about-credit">
          Online games send your name and moves to the game server so it can run your match. That
          stays in memory only, is never written to a database, and disappears once the room
          closes.
        </p>
        <p className="about-credit">
          Your browser remembers your last name, and while a match is running, how to reconnect to
          it. Both stay on your device.
        </p>
        <p className="about-credit">No cookies, no analytics, no tracking.</p>
      </>
    ),
  },
];

function AboutOverlay({ onClose }: { onClose: () => void }) {
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openTopic !== null) setOpenTopic(null);
      else onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openTopic, onClose]);

  const active = ABOUT_SUB_TOPICS.find((t) => t.key === openTopic) ?? null;

  return (
    <div className="win-overlay" onClick={onClose}>
      <div className="info-card" onClick={(e) => e.stopPropagation()}>
        {active === null ? (
          <>
            <div className="info-card-header">
              <span className="info-card-title">About</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <div className="info-card-body">
              <p>Play Hong Kong or Wenzhou mahjong solo or online with friends. MCR coming soon.</p>
              <p className="about-credit">
                Built by{" "}
                <a href="https://fledor.com" target="_blank" rel="noreferrer">
                  Fedor
                </a>
              </p>
              <div className="about-topic-list">
                {ABOUT_SUB_TOPICS.map((topic) => (
                  <button
                    key={topic.key}
                    type="button"
                    className="info-topic-row"
                    onClick={() => setOpenTopic(topic.key)}
                  >
                    {topic.title}
                  </button>
                ))}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="info-card-header">
              <button type="button" className="info-back" onClick={() => setOpenTopic(null)} aria-label="Back to about">
                ‹ Back
              </button>
              <span className="info-card-title">{active.title}</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <div className="info-card-body">{active.content()}</div>
          </>
        )}
      </div>
    </div>
  );
}

function ConfirmLeaveOverlay({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="win-overlay" onClick={onCancel}>
      <div className="win-card" onClick={(e) => e.stopPropagation()}>
        <h2>Leave game?</h2>
        <p>Your current game will be lost.</p>
        <div className="win-actions">
          <button type="button" className="btn-pixel btn-pixel--danger" onClick={onConfirm}>
            Leave
          </button>
          <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

function RotateFullscreenOverlay({ onConfirm, onCancel }: { onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="win-overlay" onClick={onCancel}>
      <div className="win-card" onClick={(e) => e.stopPropagation()}>
        <h2>Enter fullscreen?</h2>
        <p>More room without the address bar.</p>
        <div className="win-actions">
          <button type="button" className="btn-pixel" onClick={onConfirm}>
            Fullscreen
          </button>
          <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onCancel}>
            Not now
          </button>
        </div>
      </div>
    </div>
  );
}

function InfoOverlay({
  topics,
  openTopic,
  onOpenTopic,
  onClose,
}: {
  topics: { key: string; title: string; content: () => ReactNode }[];
  openTopic: string | null;
  onOpenTopic: (key: string | null) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openTopic !== null) onOpenTopic(null);
      else onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [openTopic, onOpenTopic, onClose]);

  const active = topics.find((t) => t.key === openTopic) ?? null;

  return (
    <div className="win-overlay" onClick={onClose}>
      <div className="info-card" onClick={(e) => e.stopPropagation()}>
        {active === null ? (
          <>
            <div className="info-card-header">
              <span className="info-card-title">Reference</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <ul className="info-topic-list">
              {topics.map((topic) => (
                <li key={topic.key}>
                  <button type="button" className="info-topic-row" onClick={() => onOpenTopic(topic.key)}>
                    {topic.title}
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <div className="info-card-header">
              <button
                type="button"
                className="info-back"
                onClick={() => onOpenTopic(null)}
                aria-label="Back to reference topics"
              >
                ‹ Back
              </button>
              <span className="info-card-title">{active.title}</span>
              <button type="button" className="info-close" onClick={onClose} aria-label="Close">
                <span className="info-close-x" />
              </button>
            </div>
            <div className="info-card-body">{active.content()}</div>
          </>
        )}
      </div>
    </div>
  );
}

function App() {
  const [mode, setMode] = useState<"solo" | "online" | null>(() => {
    if (hasStoredOnlineSession()) return "online";
    if (loadStoredSolo()?.started) return "solo";
    return null;
  });
  const isInitialOnlineResume = useRef(mode === "online");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);
  const [ruleset, setRuleset] = useState<RulesetId>(() => (loadStoredSolo()?.config.ruleset === "wenzhou" ? "wenzhou" : "hk"));
  const [hoveredRuleset, setHoveredRuleset] = useState<RulesetId | null>(null);
  const rulesetName = RULESETS.find((r) => r.id === ruleset)!.name.toUpperCase();
  const menuContentRef = useRef<HTMLDivElement>(null);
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
  useEffect(() => {
    window.addEventListener("resize", updateBrandLeft);
    return () => window.removeEventListener("resize", updateBrandLeft);
  }, [updateBrandLeft]);
  const setSoloSettingsCardRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const cardHeight = el.getBoundingClientRect().height;
    const brandEl = brandBoxElRef.current;
    const stackEl = brandEl?.parentElement;
    const brandHeight = brandEl?.getBoundingClientRect().height ?? 0;
    const gap = stackEl ? parseFloat(getComputedStyle(stackEl).rowGap || "0") : 0;
    const statusHeight = Math.max(0, cardHeight - brandHeight - gap);
    document.documentElement.style.setProperty("--status-box-height", `${statusHeight}px`);
  }, []);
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
  useEffect(() => {
    const engineRuleset = toEngineRuleset(ruleset);
    const useFlowers = engineRuleset === "hongkong";
    const applyRuleset = (c: MatchConfig): MatchConfig => ({
      ...c,
      ruleset: engineRuleset,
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
  const active = mode === "online" ? online : solo;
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
  const leaveGame =
    mode === "online"
      ? online.newGame
      : () => {
          solo.newGame();
          setMode(null);
        };
  const goHome = () => {
    if (mode === "online") online.newGame();
    else if (mode === "solo") solo.newGame();
    setMode(null);
    setAboutOpen(false);
  };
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
      return;
    }
    setStartPhase("despawning");
    (async () => {
      await delay(START_TILE_DESPAWN_MS);
      const ok = await waitUntil(() => startedRef.current, START_WAIT_TIMEOUT_MS);
      if (!stillCurrent()) return;
      if (!ok) {
        setStartPhase("idle");
        return;
      }
      setStartPhase("sweeping");
      await delay(START_SWEEP_MS);
      if (!stillCurrent()) return;
      setStartPhase("idle");
    })();
  }, []);
  const showMenu = !started || startPhase === "despawning";
  const mySeat: Seat = mode === "online" ? (online.mySeat ?? HUMAN_SEAT) : HUMAN_SEAT;
  const deadlineAt = mode === "online" ? online.deadlineAt : null;
  const onlineRealCount = online.lobbySeats.filter((s) => s !== null).length;
  const onlineBotCount = 4 - onlineRealCount;
  const onlineLobbySeats = mode === "online" ? online.lobbySeats : undefined;
  const isMobile = useIsMobile();
  const isPortrait = usePortraitLayout();
  const tableRef = useRef<HTMLDivElement>(null);
  const boardWidthRef = useRef<HTMLDivElement>(null);
  const oppListRef = useRef<HTMLDivElement>(null);
  const handRowRef = useRef<HTMLDivElement>(null);
  const handFooterRef = useRef<HTMLDivElement>(null);
  const portraitTopBarRef = useRef<HTMLDivElement>(null);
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
  useBoardScale(
    tableRef,
    !showMenu,
    boardShellPadding,
    boardChromeReserve,
    isMobile ? (isPortrait ? MOBILE_HAND_MIN_SCALE : MOBILE_LANDSCAPE_HAND_MIN_SCALE) : null,
    isMobile ? handRowRef : null,
    isMobile ? handFooterRef : null,
    isMobile && isPortrait ? portraitTopBarRef : null,
    isMobile,
    isMobile && !isPortrait ? boardWidthRef : null,
    isMobile && !isPortrait ? MOBILE_LANDSCAPE_HAND_RIGHT_RESERVE_WIDTH : null,
    isMobile && !isPortrait ? oppListRef : null,
  );
  const [hoveredTile, setHoveredTile] = useState<TileId | null>(null);
  const [hoverIndex, setHoverIndex] = useState(-1);
  const suppressHoverRef = useRef(false);
  const [openReferencePanel, setOpenReferencePanel] = useState<"fan" | "joker" | "turnOrder" | string | null>(null);
  const [hoveredPattern, setHoveredPattern] = useState<string | null>(null);
  const [pinnedPattern, setPinnedPattern] = useState<string | null>(null);
  const togglePattern = (name: string) => setPinnedPattern((p) => (p === name ? null : name));
  const [infoOverlayOpen, setInfoOverlayOpen] = useState(false);
  const { isFullscreen, isSupported: fullscreenSupported, toggleFullscreen } = useFullscreen();
  const { isSupported: orientationLockSupported, toggleOrientation } = useOrientationLock();
  const [rotatePromptDismissed, setRotatePromptDismissed] = useState(false);
  useEffect(() => {
    if (isPortrait) setRotatePromptDismissed(false);
  }, [isPortrait]);
  const rotateFullscreenPromptOpen =
    !showMenu && isMobile && fullscreenSupported && !isPortrait && !isFullscreen && !rotatePromptDismissed;
  const fullscreenButton = isMobile && fullscreenSupported && (
    <button
      type="button"
      className={`fullscreen-button${isFullscreen ? " fullscreen-button--active" : ""}`}
      onClick={toggleFullscreen}
      aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
    >
      <span className="fullscreen-bracket fullscreen-bracket--tl" />
      <span className="fullscreen-bracket fullscreen-bracket--br" />
    </button>
  );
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
  const [showTileLabels, setShowTileLabels] = useState(false);

  const [flash, setFlash] = useState<{
    seat: Seat;
    tile: TileId;
    key: number;
    index: number;
    dx: number;
    dy: number;
  } | null>(null);
  const prevDiscardsRef = useRef(0);
  useLayoutEffect(() => {
    if (game.discards > prevDiscardsRef.current && game.lastDiscard) {
      const { seat, tile } = game.lastDiscard;
      const index = game.players[seat]!.discards.length - 1;
      const { dx, dy } = flashOffset(sideForSeat(seat, mySeat), index);
      setFlash({ seat, tile, key: game.discards, index, dx, dy });
    }
    prevDiscardsRef.current = game.discards;
  }, [game.discards, game.lastDiscard, game.players, mySeat]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), FLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  const flashLive = flash !== null && game.players[flash.seat]!.discards.length > flash.index;

  if (showMenu) {
    const menuHidden = startPhase !== "idle";
    return (
      <div className="app-shell">
        <div className="crt-overlay" />
        <div className="vignette-overlay" />
        {!isMobile && <AmbientTileLayer forceDespawn={startPhase === "despawning"} avoidRef={menuContentRef} />}
        <button type="button" className="about-button" onClick={() => setAboutOpen(true)}>
          About
        </button>
        {aboutOpen && <AboutOverlay onClose={() => setAboutOpen(false)} />}
        {fullscreenButton}
        {rotateButton}
        <div className={`setup-shell${menuHidden ? " setup-shell--hidden" : ""}`}>
          <div className="setup-shell-content" ref={menuContentRef}>
          <div className="setup-shell-stack">
          <div className="brand-box" ref={setBrandBoxRef}>
            <button
              type="button"
              className={`brand-title${mode === null ? " brand-title--hero" : ""}`}
              onClick={goHome}
            >
              MAHJONG
            </button>
            {mode !== null && (
              <>
                <div className="brand-rule" />
                <div className="brand-ruleset">{rulesetName}</div>
              </>
            )}
          </div>
          {mode === "solo" && (
            <div className="status-box">
              <div className="brand-sub status-lines">
                <span>SOLO</span>
                <span className="brand-sub-copy-hint">vs 3 bots</span>
              </div>
            </div>
          )}
          {mode === "online" && online.roomCode === null && (
            <div className="status-box">
              <div className="brand-sub status-lines">
                {inviteRoomCode ? (
                  <>
                    <span>ROOM {inviteRoomCode}</span>
                    <span className="brand-sub-copy-hint">joining…</span>
                  </>
                ) : (
                  <>
                    <span>ONLINE</span>
                    <span className="brand-sub-copy-hint">create or join</span>
                  </>
                )}
              </div>
            </div>
          )}
          {mode === "online" && online.roomCode !== null && (
            <div className="status-box">
              <RoomCodeDisplay roomCode={online.roomCode} autoCopy={online.mySeat === 0} />
            </div>
          )}
          </div>
          {mode === null && (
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
              </div>
            </div>
          )}
          {mode === "online" && (
            <OnlineLobby
              online={online}
              onBack={() => setMode(null)}
              onStartGame={() => beginStartTransition(online.startGame, !isMobile)}
              initialJoinCode={inviteRoomCode}
              resumeEvenIfSolo={isInitialOnlineResume.current}
            />
          )}
          {mode === "solo" && (
            <div className="setup-card setup-card--settings" ref={setSoloSettingsCardRef}>
              <MatchConfigFields config={config} setConfig={setConfig} />
              <button type="button" className="btn-pixel" onClick={() => beginStartTransition(startGame, !isMobile)}>
                Start game
              </button>
              <button type="button" className="btn-pixel btn-pixel--ghost" onClick={() => setMode(null)}>
                Back
              </button>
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
  const isMyDiscardTurn = game.phase === "discard" && game.current === mySeat;
  const isMyMaidiTurn = game.phase === "maidi" && game.maidiActive === null && mySeat === game.dealer;
  const isMyDingdiTurn =
    game.phase === "maidi" && game.maidiActive === true && game.dingdiPending.includes(mySeat);
  const showTurnTimer = deadlineAt !== null && (isMyDiscardTurn || myClaim || isMyMaidiTurn || isMyDingdiTurn);
  const cornerVisibility = startPhase === "sweeping" ? " corner--hidden" : "";
  const legalActions =
    isMyDiscardTurn || myClaim || isMyMaidiTurn || isMyDingdiTurn ? getLegalActions(game, mySeat) : [];
  const canMaidi = isMyMaidiTurn && legalActions.some((a) => a.type === "maidi");
  const canDingdi = isMyDingdiTurn && legalActions.some((a) => a.type === "dingdi");
  const legalDiscardTiles = isMyDiscardTurn
    ? new Set(legalActions.filter((a) => a.type === "discard").map((a) => a.tile))
    : null;
  const canZimo = isMyDiscardTurn && legalActions.some((a) => a.type === "zimo");
  const zimoFan = canZimo ? currentHandFan(game, mySeat, true) : null;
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
  else if (game.phase === "claim") status = `${seatLabel(game.lastDiscard!.seat, game.dealer).toUpperCase()}'S TURN`;
  else if (game.phase === "discard" && game.current === mySeat) status = "DISCARD?";
  else status = `${seatLabel(game.current, game.dealer).toUpperCase()}'S TURN`;

  const onDiscard = (tile: TileId) => {
    dispatch({ type: "discard", tile });
    setHoveredTile(null);
    setHoverIndex(-1);
    suppressHoverRef.current = true;
  };
  const isMyTurn = game.current === mySeat && (game.phase === "discard" || game.phase === "draw");

  const waitsPreview: WaitInfo[] =
    isMyDiscardTurn && hoverIndex !== -1 ? waitsAfterDiscard(game, mySeat, handTiles[hoverIndex]!) : [];

  const maxHand = maxHandTiles(game.ruleset);
  const handRowTiles = isMobile && isPortrait ? Math.min(MOBILE_HAND_ROW_TILES, maxHand) : maxHand;
  const handTileW = isMobile ? (isPortrait ? MOBILE_HAND_TILE_W : MOBILE_LANDSCAPE_HAND_TILE_W) : HAND_TILE_W;
  const handTileH = isMobile ? (isPortrait ? MOBILE_HAND_TILE_H : MOBILE_LANDSCAPE_HAND_TILE_H) : HAND_TILE_H;
  const handRowWidth = handTileW * handRowTiles + HAND_GAP * (handRowTiles - 1) + HAND_PAD_X * 2 + DRAWN_GAP + 4;
  const handRowMaxRows = isMobile ? Math.ceil(maxHand / handRowTiles) : 1;
  const handRowMinHeight = handTileH * handRowMaxRows + HAND_GAP * (handRowMaxRows - 1) + HAND_PAD_Y * 2 + 4;

  const renderFanValuesContent = () => (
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

  const renderTurnOrderContent = () => (
    <ul className="rules-list rules-list--text">
      <li className="rules-row rules-row--text">Dealer is East (dong); the other three seats follow in order.</li>
      <li className="rules-row rules-row--text">
        Dealer keeps the deal on a win or a draw. Otherwise it passes to the next seat, not the winner.
      </li>
      <li className="rules-row rules-row--text">
        A round is four dealer terms, each seat dealing once. Holding the deal still counts as one term, so a round
        can run past four hands. Wind moves on after each round; a full game is four rounds.
      </li>
      <li className="rules-row rules-row--text">
        With the consecutive-dealer bonus on, each extra hand a dealer holds the deal adds +1 fan to the winner.
      </li>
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

  const infoTopics: { key: string; title: string; content: () => ReactNode }[] = [
    game.ruleset === "wenzhou"
      ? { key: "joker", title: "JOKER & CAISHEN", content: renderJokerCaishenContent }
      : { key: "fan", title: "FAN VALUES", content: renderFanValuesContent },
    ...activeRuleGroups.map((group) => ({
      key: group.groupKey,
      title: group.title,
      content: () => renderRuleGroupContent(group),
    })),
    { key: "turnOrder", title: "TURN ORDER", content: renderTurnOrderContent },
  ];

  const portraitFullscreenNudge = isMobile && isPortrait && isFullscreen ? "14px" : "0px";

  return (
    <TileLabelContext.Provider value={showTileLabels}>
    <div
      className={`app-shell${isMobile && !isPortrait ? " app-shell--landscape-board" : ""}`}
      style={{ "--portrait-nudge": portraitFullscreenNudge } as CSSProperties}
    >
      <div className="crt-overlay" />
      <div className="vignette-overlay" />
      {startPhase === "sweeping" && <div className="crt-sweep-line" />}

      {isMobile && isPortrait ? (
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
                {game.ruleset === "wenzhou" ? "WENZHOU" : "HONG KONG"}
              </span>
            </div>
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
              onToggle={() => setShowTileLabels((v) => !v)}
            />
            {mode === "online" && (
              <span className="portrait-top-bar-online">
                {onlineRealCount}P{onlineBotCount > 0 && ` · ${onlineBotCount}B`}
                {onlineBotCount > 0 && online.roomCode && ` · ${online.roomCode}`}
              </span>
            )}
          </div>
          <div className="portrait-stat-bar">
            <div className="portrait-stat-box">
              <span className="stat-label">WALL</span>
              <span className="portrait-stat-value">{tilesRemaining(game)}</span>
            </div>
            <div className="portrait-stat-box">
              <span className="stat-label">RND</span>
              <span className="portrait-stat-value">{game.roundNumber}</span>
            </div>
            {game.ruleset === "wenzhou" && game.jokerTile !== null && (
              <div className="portrait-stat-box">
                <span className="stat-label">JOKER</span>
                <Tile face={tileFace(game.jokerTile)} w={18} h={25} />
              </div>
            )}
            {game.scores.map((pts, seatIndex) => {
              const seat = seatIndex as Seat;
              return (
                <div className="portrait-stat-box" key={seat}>
                  <span className="portrait-stat-box-id">
                    <span className={`score-name${seat === game.dealer ? " score-name--dealer" : ""}`}>
                      {seatDisplayName(seat, mySeat, onlineLobbySeats)}
                    </span>
                    <WindBadge seat={seat} dealer={game.dealer} />
                  </span>
                  <span className={`portrait-stat-value${seat === mySeat ? " score-pts--mine" : ""}`}>{pts}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className={`corner corner--left${cornerVisibility}`} ref={cornerLeftRef}>
          <div className="brand-box">
            <button type="button" className="brand-title" onClick={() => setConfirmLeaveOpen(true)}>MAHJONG</button>
            <div className="brand-rule" />
            <div className="brand-ruleset">{game.ruleset === "wenzhou" ? "WENZHOU" : "HONG KONG"}</div>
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
                <span>SOLO</span>
                <span className="brand-sub-copy-hint">vs 3 bots</span>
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
                rotation={0}
                tileSize={{ w: PLAYER_MELD_TILE_W, h: PLAYER_MELD_TILE_H }}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
            </div>
          </div>
        ) : (
          <>
            <OpponentPanel side="top" game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} />
            <OpponentPanel side="left" game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} />
            <OpponentPanel side="right" game={game} mySeat={mySeat} lobbySeats={onlineLobbySeats} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} />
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
                  <span className="prompt-text">{status}</span>
                </div>
                {flashLive && (
                  <DiscardFlash
                    key={flash!.key}
                    zone={sideForSeat(flash!.seat, mySeat)}
                    tile={flash!.tile}
                    dx={flash!.dx}
                    dy={flash!.dy}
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
                {(canZimo || canFlowerWin || gangActions.length > 0 || myClaim || canMaidi || canDingdi) && (
                  <ActionOverlay
                    canZimo={canZimo}
                    zimoFan={zimoFan}
                    canFlowerWin={canFlowerWin}
                    gangActions={gangActions}
                    gangTiles={gangTiles}
                    myClaim={myClaim}
                    claimActions={claimActions}
                    claimButtonLabel={claimButtonLabel}
                    claimType={claimType}
                    passAction={passAction}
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
              {!isMobile && (
                <span className="hand-label-id">
                  <span className={`hand-label-name${mySeat === game.dealer ? " hand-label-name--dealer" : ""}`}>
                    {seatDisplayName(mySeat, mySeat, onlineLobbySeats)}
                  </span>
                  <WindBadge seat={mySeat} dealer={game.dealer} />
                </span>
              )}
              <MeldGroup
                melds={human.melds}
                flowers={human.flowers}
                rotation={0}
                tileSize={{ w: 30, h: 42 }}
                hoveredTile={hoveredTile}
                setHoveredTile={setHoveredTile}
              />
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
            onMouseMove={() => (suppressHoverRef.current = false)}
          >
            {handTiles.map((tile, i) => {
              const isDrawn = i === drawnIndex;
              const canDiscardThis = legalDiscardTiles === null || legalDiscardTiles.has(tile);
              return (
                <div
                  className={`hand-tile-wrap${hoverIndex === i ? " hand-tile-wrap--hover" : ""}${
                    isMyDiscardTurn && !canDiscardThis ? " hand-tile-wrap--disabled" : ""
                  }`}
                  key={i}
                  style={isDrawn ? { marginLeft: DRAWN_GAP } : undefined}
                  onMouseEnter={() => {
                    if (suppressHoverRef.current) return;
                    setHoverIndex(i);
                    setHoveredTile(tile);
                  }}
                  onMouseLeave={() => {
                    setHoverIndex((h) => (h === i ? -1 : h));
                    setHoveredTile(null);
                  }}
                  onClick={
                    game.phase === "discard" && game.current === mySeat && canDiscardThis
                      ? () => onDiscard(tile)
                      : undefined
                  }
                >
                  <Tile
                    face={tileFace(tile)}
                    w={handTileW}
                    h={handTileH}
                    highlight={isMyTurn || hoveredTile === tile}
                    dimmed={!canDiscardThis || (hoveredTile !== null && !(isMyTurn || hoveredTile === tile))}
                  />
                  {hoverIndex === i && waitsPreview.length > 0 && <WaitsTooltip waits={waitsPreview} />}
                </div>
              );
            })}
            {isMobile && isPortrait && (
              <span className="hand-corner-label">
                <span className={`hand-label-name${mySeat === game.dealer ? " hand-label-name--dealer" : ""}`}>
                  {seatDisplayName(mySeat, mySeat, onlineLobbySeats)}
                </span>
                <WindBadge seat={mySeat} dealer={game.dealer} />
              </span>
            )}
          </div>
        </div>
      </footer>
      </div>

      {isMobile ? (
        <>
          {!isPortrait && (
            <>
              <button
                type="button"
                className="info-button"
                onClick={() => setInfoOverlayOpen(true)}
                aria-label="Rules & reference"
              >
                <span className="pixel-i-icon" />
              </button>
              <TileLabelToggleButton
                className="info-tile-labels-toggle"
                showTileLabels={showTileLabels}
                onToggle={() => setShowTileLabels((v) => !v)}
              />
            </>
          )}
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
      ) : (
        <div className={`corner corner--right${cornerVisibility}`}>
          {game.ruleset === "wenzhou" ? (
            <div className="rules-box">
              <button
                type="button"
                className="rules-header"
                onClick={() => setOpenReferencePanel((p) => (p === "joker" ? null : "joker"))}
                aria-label={
                  openReferencePanel === "joker" ? "Collapse joker and caishen" : "Expand joker and caishen"
                }
              >
                <span className="rules-title">JOKER &amp; CAISHEN</span>
                <span className="rules-toggle">{openReferencePanel === "joker" ? "−" : "+"}</span>
              </button>
              {openReferencePanel === "joker" && renderJokerCaishenContent()}
            </div>
          ) : (
            <div className="rules-box">
              <button
                type="button"
                className="rules-header"
                onClick={() => setOpenReferencePanel((p) => (p === "fan" ? null : "fan"))}
                aria-label={openReferencePanel === "fan" ? "Collapse fan values" : "Expand fan values"}
              >
                <span className="rules-title">FAN VALUES</span>
                <span className="rules-toggle">{openReferencePanel === "fan" ? "−" : "+"}</span>
              </button>
              {openReferencePanel === "fan" && renderFanValuesContent()}
            </div>
          )}
          {activeRuleGroups.map((group) => (
            <div className="rules-box" key={group.groupKey}>
              <button
                type="button"
                className="rules-header"
                onClick={() => setOpenReferencePanel((p) => (p === group.groupKey ? null : group.groupKey))}
                aria-label={
                  openReferencePanel === group.groupKey ? `Collapse ${group.title}` : `Expand ${group.title}`
                }
              >
                <span className="rules-title">{group.title}</span>
                <span className="rules-toggle">{openReferencePanel === group.groupKey ? "−" : "+"}</span>
              </button>
              {openReferencePanel === group.groupKey && renderRuleGroupContent(group)}
            </div>
          ))}
          <div className="rules-box">
            <button
              type="button"
              className="rules-header"
              onClick={() => setOpenReferencePanel((p) => (p === "turnOrder" ? null : "turnOrder"))}
              aria-label={openReferencePanel === "turnOrder" ? "Collapse turn order" : "Expand turn order"}
            >
              <span className="rules-title">TURN ORDER</span>
              <span className="rules-toggle">{openReferencePanel === "turnOrder" ? "−" : "+"}</span>
            </button>
            {openReferencePanel === "turnOrder" && renderTurnOrderContent()}
          </div>
          <label className="corner-toggle">
            <span>Tile labels</span>
            <input type="checkbox" checked={showTileLabels} onChange={(e) => setShowTileLabels(e.target.checked)} />
          </label>
        </div>
      )}

      <WinBanner
        game={game}
        mySeat={mySeat}
        lobbySeats={onlineLobbySeats}
        onNext={nextHand}
        onNewGame={leaveGame}
        gameOver={gameOver}
      />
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
  );
}

export default App;
