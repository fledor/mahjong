import {
  fullHandCounts,
  getLegalActions,
  parseTile,
  scoreWinner,
  SEAT_WIND,
  settleScore,
  tileToString,
  tilesRemaining,
  type GameState,
  type MeldedSet,
  type PlayerState,
  type Seat,
  type TileId,
  type WindName,
} from "@mahjong/rules-engine";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { HUMAN_SEAT, useGame } from "./useGame";
import { Tile } from "./Tile";
import { TileLabelContext } from "./TileLabelContext";
import { tileFace } from "./tileArt";
import "./App.css";

type Side = "top" | "left" | "right" | "bottom";

const SIDES: Record<Side, { seat: Seat; dir: "up" | "left" | "right" }> = {
  top: { seat: 2, dir: "up" },
  left: { seat: 3, dir: "left" },
  right: { seat: 1, dir: "right" },
  bottom: { seat: 0, dir: "up" },
};

const SEAT_TO_SIDE: Record<Seat, Side> = { 0: "bottom", 1: "right", 2: "top", 3: "left" };

const ROTATION: Record<Side, 0 | 90 | 180 | 270> = { bottom: 0, top: 180, left: 90, right: 270 };

const FLASH_ROTATION: Record<Side, number> = { bottom: 0, top: 180, left: 90, right: -90 };

const WIND_GLYPH: Record<WindName, string> = { dong: "東", nan: "南", xi: "西", bei: "北" };

const FAN_VALUES: { name: string; fan: number }[] = [
  { name: "All One Suit", fan: 7 },
  { name: "Small Three Dragons", fan: 5 },
  { name: "All Pungs", fan: 3 },
  { name: "Mixed One Suit", fan: 3 },
  { name: "Flower Hand", fan: 3 },
  { name: "Complete Seasons", fan: 2 },
  { name: "Complete Flowers", fan: 2 },
  { name: "Win by Kong", fan: 2 },
  { name: "Self-Pick", fan: 1 },
  { name: "Robbing the Kong", fan: 1 },
  { name: "Win by Last Catch", fan: 1 },
  { name: "Fully Concealed Hand", fan: 1 },
  { name: "No Flowers", fan: 1 },
  { name: "Flower (matched)", fan: 1 },
  { name: "All Chow", fan: 1 },
  { name: "Mixed Orphans", fan: 1 },
  { name: "Dragon Peng", fan: 1 },
  { name: "Seat Wind", fan: 1 },
  { name: "Prevalent Wind", fan: 1 },
];

const FAN_VALUES_SORTED = [...FAN_VALUES].sort((a, b) => a.fan - b.fan);

const LIMIT_HANDS = [
  "Heavenly Hand",
  "Earthly Hand",
  "All Kongs",
  "All Terminals",
  "All Honors",
  "Nine Gates",
  "Kaan Kaan Hand",
  "Great Three Dragons",
  "Great Four Winds",
  "Small Four Winds",
  "Thirteen Orphans",
  "Win by Double Kong",
  "Eight Immortals",
];

const SEASON_TILE_IDS: TileId[] = [34, 35, 36, 37];
const FLOWER_TILE_IDS: TileId[] = [38, 39, 40, 41];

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
  "Flower (matched)": {
    tiles: [SEASON_TILE_IDS[0]!],
    description: "A flower or season tile matching your own seat wind — 1 fan each.",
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
    description: "The dealer's own opening 13 tiles already form a complete winning hand.",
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

const MAX_HAND_TILES = 14;
const HAND_TILE_W = 56;
const HAND_GAP = 5;
const HAND_PAD_X = 18;
const DRAWN_GAP = 10;

const DISCARD_TILE_W = 30;
const DISCARD_TILE_H = 41;

const DISCARD_ROW_CAPACITY = [6, 7, 8];
const DISCARD_LOCAL_W =
  Math.max(...DISCARD_ROW_CAPACITY) * DISCARD_TILE_W + (Math.max(...DISCARD_ROW_CAPACITY) - 1) * 3;
const DISCARD_LOCAL_H = DISCARD_TILE_H * DISCARD_ROW_CAPACITY.length + 3 * (DISCARD_ROW_CAPACITY.length - 1);

function discardTilePosition(index: number): { x: number; y: number } {
  let row = 0;
  let col = index;
  while (row < DISCARD_ROW_CAPACITY.length - 1 && col >= DISCARD_ROW_CAPACITY[row]!) {
    col -= DISCARD_ROW_CAPACITY[row]!;
    row++;
  }
  return { x: col * (DISCARD_TILE_W + 3), y: row * (DISCARD_TILE_H + 3) };
}

const FLASH_TILE_W = 72;
const FLASH_TILE_H = 98;
const FLASH_DURATION_MS = 700;

function flashOffset(zone: Side, index: number): { dx: number; dy: number } {
  const { x, y } = discardTilePosition(index);
  const dxLocal = x + DISCARD_TILE_W / 2 - DISCARD_LOCAL_W / 2;
  const dyLocal = y + DISCARD_TILE_H / 2 - DISCARD_LOCAL_H / 2;
  switch (ROTATION[zone]) {
    case 0:
      return { dx: dxLocal, dy: dyLocal };
    case 180:
      return { dx: -dxLocal, dy: -dyLocal };
    case 90:
      return { dx: -dyLocal, dy: dxLocal };
    case 270:
      return { dx: dyLocal, dy: -dxLocal };
  }
}


function seatLabel(seat: Seat): string {
  const wind = SEAT_WIND[seat];
  return wind.charAt(0).toUpperCase() + wind.slice(1);
}

function concealedCount(player: PlayerState): number {
  let n = 0;
  for (let i = 0; i < player.concealed.length; i++) n += player.concealed[i]!;
  return n;
}

function tilesFromCounts(counts: ArrayLike<number>): TileId[] {
  const tiles: TileId[] = [];
  for (let t = 0; t < counts.length; t++) {
    for (let i = 0; i < counts[t]!; i++) tiles.push(t);
  }
  return tiles;
}

function orderHand(counts: ArrayLike<number>, drawnTile: TileId | null): { tiles: TileId[]; drawnIndex: number } {
  const tiles = tilesFromCounts(counts);
  const idx = drawnTile === null ? -1 : tiles.indexOf(drawnTile);
  if (idx === -1) return { tiles, drawnIndex: -1 };
  tiles.splice(idx, 1);
  tiles.push(drawnTile!);
  return { tiles, drawnIndex: tiles.length - 1 };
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

function BackTile({ side }: { side: Side }) {
  const vertical = side === "left" || side === "right";
  const w = vertical ? DISCARD_TILE_H : DISCARD_TILE_W;
  const h = vertical ? DISCARD_TILE_W : DISCARD_TILE_H;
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
  hoveredTile,
  setHoveredTile,
}: {
  side: Side;
  game: GameState;
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
}) {
  const { seat } = SIDES[side];
  const player = game.players[seat]!;
  const isTurn = (game.phase === "draw" || game.phase === "discard") && game.current === seat;
  const vertical = side === "left" || side === "right";
  const count = concealedCount(player);

  const label = (
    <div className={`opp-label${isTurn ? " opp-label--active" : ""}`}>
      <span className="opp-wind">{side === "top" ? "XI" : side === "left" ? "BEI" : "NAN"}</span>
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
            return (
              <Tile
                face={tileFace(tile)}
                w={DISCARD_TILE_W}
                h={DISCARD_TILE_H}
                key={i}
                style={{ position: "absolute", left: x, top: y }}
                highlight={(lastInPlay && i === tiles.length - 1) || hoveredTile === tile}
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

function DiscardFlash({ zone, tile, dx, dy }: { zone: Side; tile: TileId; dx: number; dy: number }) {
  return (
    <div className={`discard-cell discard-cell--${zone} discard-flash`}>
      <div
        className="discard-flash-tile"
        style={
          {
            "--flash-dx": `${dx}px`,
            "--flash-dy": `${dy}px`,
            "--flash-rot": `${FLASH_ROTATION[zone]}deg`,
            animationDuration: `${FLASH_DURATION_MS}ms`,
          } as CSSProperties
        }
      >
        <Tile face={tileFace(tile)} w={FLASH_TILE_W} h={FLASH_TILE_H} />
      </div>
    </div>
  );
}

const PATTERN_FILLER_STYLE: CSSProperties = { filter: "grayscale(1) brightness(0.6)", opacity: 0.7 };

function PatternTooltip({ tiles, fillerTiles = [], description }: PatternInfo) {
  return (
    <div className="pattern-tooltip">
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

function WinBanner({ game, onNext, onNewGame }: { game: GameState; onNext: () => void; onNewGame: () => void }) {
  const settlement = settleScore(game);
  if (game.phase === "draw-game") {
    return (
      <div className="win-overlay">
        <div className="win-card">
          <h2>Draw game</h2>
          <p>The wall is exhausted with no winner.</p>
          <div className="win-actions">
            <button type="button" className="btn-pixel" onClick={onNext}>
              Next hand
            </button>
            <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onNewGame}>
              New game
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
  return (
    <div className="win-overlay">
      <div className="win-card">
        <h2>
          {seatLabel(game.winner)} won by {game.winnerType === "hu" ? "hu" : "zimo"}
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
        <div className="win-actions">
          <button type="button" className="btn-pixel" onClick={onNext}>
            Next hand
          </button>
          <button type="button" className="btn-pixel btn-pixel--ghost" onClick={onNewGame}>
            New game
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const { game, dispatch, newGame, nextHand, startGame, config, setConfig, started } = useGame();
  const [hoveredTile, setHoveredTile] = useState<TileId | null>(null);
  const [hoverIndex, setHoverIndex] = useState(-1);
  const [rulesOpen, setRulesOpen] = useState(true);
  const [hoveredPattern, setHoveredPattern] = useState<string | null>(null);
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
  useEffect(() => {
    if (game.discards > prevDiscardsRef.current && game.lastDiscard) {
      const { seat, tile } = game.lastDiscard;
      const index = game.players[seat]!.discards.length - 1;
      const { dx, dy } = flashOffset(SEAT_TO_SIDE[seat], index);
      setFlash({ seat, tile, key: game.discards, index, dx, dy });
    }
    prevDiscardsRef.current = game.discards;
  }, [game.discards, game.lastDiscard, game.players]);
  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), FLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [flash]);
  const flashLive = flash !== null && game.players[flash.seat]!.discards.length > flash.index;

  if (!started) {
    return (
      <div className="app-shell">
        <div className="crt-overlay" />
        <div className="vignette-overlay" />
        <div className="setup-shell">
          <div className="brand-box">
            <div className="brand-title">MAHJONG</div>
            <div className="brand-rule" />
            <div className="brand-sub">
              HONG KONG
              <br />
              HOTSEAT · 3 BOTS
            </div>
          </div>
          <div className="setup-card">
            <label className="setup-field">
              <span>Minimum fan</span>
              <select
                className="setup-select"
                value={config.minFan}
                onChange={(e) => setConfig({ ...config, minFan: Number(e.target.value) })}
              >
                {[0, 1, 2, 3].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label className="setup-field setup-field--check">
              <input
                type="checkbox"
                checked={config.useFlowers}
                onChange={(e) => setConfig({ ...config, useFlowers: e.target.checked })}
              />
              <span>Flowers</span>
            </label>
            <label className="setup-field setup-field--check">
              <input
                type="checkbox"
                checked={config.noFlowersBonus}
                onChange={(e) => setConfig({ ...config, noFlowersBonus: e.target.checked })}
              />
              <span>No-flowers bonus</span>
            </label>
            <div className="setup-divider" />
            <label className="setup-field setup-field--check">
              <input
                type="checkbox"
                checked={showTileLabels}
                onChange={(e) => setShowTileLabels(e.target.checked)}
              />
              <span>Tile labels (1-9, N/E/S/W, G/W/R)</span>
            </label>
            <button type="button" className="btn-pixel" onClick={startGame}>
              Start game
            </button>
          </div>
        </div>
      </div>
    );
  }

  const human = game.players[HUMAN_SEAT]!;
  const justDrawnTile =
    game.phase === "discard" && game.current === HUMAN_SEAT && game.allowSelfDrawWin ? game.lastDraw : null;
  const { tiles: handTiles, drawnIndex } = orderHand(human.concealed, justDrawnTile);

  const myClaim = game.phase === "claim" && game.pendingClaim?.seat === HUMAN_SEAT;
  const canZimo =
    game.phase === "discard" && game.current === HUMAN_SEAT && getLegalActions(game).some((a) => a.type === "zimo");
  const canFlowerWin =
    game.phase === "discard" &&
    game.current === HUMAN_SEAT &&
    getLegalActions(game).some((a) => a.type === "flower-win");
  const gangActions =
    game.phase === "discard" && game.current === HUMAN_SEAT
      ? getLegalActions(game).filter((a) => a.type === "gang")
      : [];
  const claimActions = myClaim ? getLegalActions(game).filter((a) => a.type === "claim") : [];
  const passAction = myClaim ? getLegalActions(game).find((a) => a.type === "pass") : undefined;
  const claimType = game.pendingClaim?.type;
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
  else if (myClaim) status = "CLAIM?";
  else if (game.phase === "claim") status = `${seatLabel(game.pendingClaim!.seat).toUpperCase()} DECIDING…`;
  else if (game.phase === "discard" && game.current === HUMAN_SEAT) status = "DISCARD?";
  else status = `${seatLabel(game.current).toUpperCase()}'S TURN`;

  const onDiscard = (tile: TileId) => dispatch({ type: "discard", tile });
  const isMyTurn = game.current === HUMAN_SEAT && (game.phase === "discard" || game.phase === "draw");

  const handRowWidth = HAND_TILE_W * MAX_HAND_TILES + HAND_GAP * (MAX_HAND_TILES - 1) + HAND_PAD_X * 2 + DRAWN_GAP;

  return (
    <TileLabelContext.Provider value={showTileLabels}>
    <div className="app-shell">
      <div className="crt-overlay" />
      <div className="vignette-overlay" />
      <div className="rotate-hint">Rotate your device for the best view</div>

      <div className="corner corner--left">
        <div className="brand-box">
          <div className="brand-title">MAHJONG</div>
          <div className="brand-rule" />
          <div className="brand-sub">
            HONG KONG
            <br />
            HOTSEAT · 3 BOTS
          </div>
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
        <div className="score-box">
          {game.scores.map((pts, seat) => (
            <div className="score-row" key={seat}>
              <span className="score-name">{SEAT_WIND[seat].toUpperCase()}</span>
              <span className={`score-pts${seat === HUMAN_SEAT ? " score-pts--mine" : ""}`}>{pts}</span>
            </div>
          ))}
        </div>
        <button type="button" className="btn-pixel" onClick={newGame}>
          New game
        </button>
        <label className="corner-toggle">
          <input type="checkbox" checked={showTileLabels} onChange={(e) => setShowTileLabels(e.target.checked)} />
          <span>Tile labels</span>
        </label>
      </div>

      <div className="corner corner--right">
        <div className="rules-box">
          <button
            type="button"
            className="rules-header"
            onClick={() => setRulesOpen((open) => !open)}
            aria-label={rulesOpen ? "Collapse fan values" : "Expand fan values"}
          >
            <span className="rules-title">FAN VALUES</span>
            <span className="rules-toggle">{rulesOpen ? "−" : "+"}</span>
          </button>
          {rulesOpen && (
            <>
              <ul className="rules-list">
                {FAN_VALUES_SORTED.map((entry) => (
                  <li
                    className="rules-row"
                    key={entry.name}
                    onMouseEnter={() => setHoveredPattern(entry.name)}
                    onMouseLeave={() => setHoveredPattern(null)}
                  >
                    <span className="rules-name">{entry.name}</span>
                    <span className="rules-fan">{entry.fan}</span>
                    {hoveredPattern === entry.name && PATTERN_INFO[entry.name] && (
                      <PatternTooltip {...PATTERN_INFO[entry.name]!} />
                    )}
                  </li>
                ))}
              </ul>
              <div className="rules-divider" />
              <div className="rules-title">LIMIT HANDS</div>
              <ul className="rules-list">
                {LIMIT_HANDS.map((name) => (
                  <li
                    className="rules-row"
                    key={name}
                    onMouseEnter={() => setHoveredPattern(name)}
                    onMouseLeave={() => setHoveredPattern(null)}
                  >
                    <span className="rules-name rules-name--limit">{name}</span>
                    {hoveredPattern === name && PATTERN_INFO[name] && <PatternTooltip {...PATTERN_INFO[name]!} />}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>

      <main className="board">
        <OpponentPanel side="top" game={game} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} />
        <OpponentPanel side="left" game={game} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} />
        <OpponentPanel side="right" game={game} hoveredTile={hoveredTile} setHoveredTile={setHoveredTile} />

        <div className="felt">
          <div className="felt-inner">
            <div className="felt-frame" />
            <div className="felt-grid-outer">
              <div className="felt-grid">
                <DiscardZone
                  zone="top"
                  tiles={game.players[2]!.discards}
                  lastInPlay={game.lastDiscard?.seat === 2}
                  hideLastTile={flash?.seat === 2 ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <DiscardZone
                  zone="left"
                  tiles={game.players[3]!.discards}
                  lastInPlay={game.lastDiscard?.seat === 3}
                  hideLastTile={flash?.seat === 3 ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <DiscardZone
                  zone="right"
                  tiles={game.players[1]!.discards}
                  lastInPlay={game.lastDiscard?.seat === 1}
                  hideLastTile={flash?.seat === 1 ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <DiscardZone
                  zone="bottom"
                  tiles={game.players[0]!.discards}
                  lastInPlay={game.lastDiscard?.seat === 0}
                  hideLastTile={flash?.seat === 0 ? flash.tile : null}
                  hoveredTile={hoveredTile}
                  setHoveredTile={setHoveredTile}
                />
                <div className="prompt-box">
                  <span className="prompt-glyph">{WIND_GLYPH[game.prevalentWind]}</span>
                  <span className="prompt-text">{status}</span>
                  {(canZimo || canFlowerWin || gangActions.length > 0 || myClaim) && (
                    <div className="prompt-actions">
                      {canZimo && (
                        <button type="button" className="btn-pixel btn-pixel--sm" onClick={() => dispatch({ type: "zimo" })}>
                          Zimo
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
                          <button
                            type="button"
                            className="btn-pixel btn-pixel--sm"
                            key={i}
                            onClick={() => dispatch(action)}
                          >
                            {action.added ? `Gang+ ${tileToString(action.tile)}` : `Gang ${tileToString(action.tile)}`}
                          </button>
                        ) : null,
                      )}
                      {myClaim && (
                        <>
                          <button
                            type="button"
                            className="btn-pixel"
                            onClick={() => claimActions[0] && dispatch(claimActions[0])}
                          >
                            {claimButtonLabel}
                          </button>
                          {passAction && (
                            <button
                              type="button"
                              className="btn-pixel btn-pixel--ghost"
                              onClick={() => dispatch(passAction)}
                            >
                              Pass
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
                {flashLive && (
                  <DiscardFlash
                    key={flash!.key}
                    zone={SEAT_TO_SIDE[flash!.seat]}
                    tile={flash!.tile}
                    dx={flash!.dx}
                    dy={flash!.dy}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="hand-footer">
        <div className="hand-footer-inner">
          <div className="hand-label-float">
            <span className="hand-label-name">DONG (YOU)</span>
            <MeldGroup
              melds={human.melds}
              flowers={human.flowers}
              rotation={0}
              tileSize={{ w: 30, h: 42 }}
              hoveredTile={hoveredTile}
              setHoveredTile={setHoveredTile}
            />
          </div>
          <div className="hand-row" style={{ width: handRowWidth }}>
            {handTiles.map((tile, i) => {
              const isDrawn = i === drawnIndex;
              return (
                <div
                  className={`hand-tile-wrap${hoverIndex === i ? " hand-tile-wrap--hover" : ""}`}
                  key={i}
                  style={isDrawn ? { marginLeft: DRAWN_GAP } : undefined}
                  onMouseEnter={() => {
                    setHoverIndex(i);
                    setHoveredTile(tile);
                  }}
                  onMouseLeave={() => {
                    setHoverIndex((h) => (h === i ? -1 : h));
                    setHoveredTile(null);
                  }}
                  onClick={
                    game.phase === "discard" && game.current === HUMAN_SEAT ? () => onDiscard(tile) : undefined
                  }
                >
                  <Tile
                    face={tileFace(tile)}
                    w={HAND_TILE_W}
                    h={78}
                    highlight={isMyTurn || hoveredTile === tile}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </footer>

      <WinBanner game={game} onNext={nextHand} onNewGame={newGame} />
    </div>
    </TileLabelContext.Provider>
  );
}

export default App;
