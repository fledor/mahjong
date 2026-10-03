import { type GameState, type Seat, type TileId } from "@mahjong/rules-engine";
import { type LobbySeat } from "@mahjong/protocol";
import { ROTATION, type Side } from "./boardMath";
import { concealedCount } from "./handUtils";
import { seatForSide, seatDisplayName } from "./seats";
import { WindBadge, BackTile, MeldGroup } from "./BoardPieces";
import { opponentMelds } from "./boardView";

/* Portrait opponents' melds: smaller than the discards, so the side columns leave the felt more
 * width. Matches .opp--compact .opp-meld-box and .opp-meld-reserve in App.css. */
const COMPACT_MELD_TILE = { w: 24, h: 33 };

function isSeatTurn(game: GameState, seat: Seat): boolean {
  return (game.phase === "draw" || game.phase === "discard") && game.current === seat;
}

/* A seat's name and wind. The portrait version also carries what its missing rack and score
 * sidebar would show: the score and the concealed count. */
export function SeatLabel({
  seat,
  game,
  mySeat,
  lobbySeats,
  portrait = false,
  className = "",
}: {
  seat: Seat;
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  portrait?: boolean;
  className?: string;
}) {
  const player = game.players[seat]!;
  const count = concealedCount(player);
  return (
    <div className={`opp-label${isSeatTurn(game, seat) ? " opp-label--active" : ""} ${className}`}>
      <span className={`opp-name${seat === game.dealer ? " opp-name--dealer" : ""}`}>{seatDisplayName(seat, mySeat, lobbySeats)}</span>
      <WindBadge seat={seat} dealer={game.dealer} />
      {portrait && (
        <span className="opp-score">
          {game.scores[seat]}
          <span className="opp-count" aria-label={`${count} concealed tiles`}><span className="opp-count-tile" />{count}</span>
        </span>
      )}
    </div>
  );
}

export function OpponentPanel({
  side,
  game,
  mySeat,
  lobbySeats,
  hoveredTile,
  setHoveredTile,
  compact = false,
}: {
  side: Side;
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  hoveredTile: TileId | null;
  setHoveredTile: (t: TileId | null) => void;
  /* Portrait shows only the melds; the seat's label sits at the screen edge instead, and there is
   * no rack of tile backs, so the table gets the rack's width. */
  compact?: boolean;
}) {
  const seat = seatForSide(side, mySeat);
  const player = game.players[seat]!;
  const vertical = side === "left" || side === "right";

  // Anchor labels to the reserved rack so a changing tile count cannot move them.
  const backs = !compact && (
    <div
      className={`opp-backs${isSeatTurn(game, seat) ? " opp-backs--active" : ""}${vertical ? " opp-backs--vertical" : ""}${side === "right" ? " opp-backs--end" : ""}`}
    >
      <SeatLabel seat={seat} game={game} mySeat={mySeat} lobbySeats={lobbySeats} />
      {Array.from({ length: concealedCount(player) }).map((_, i) => (
        <BackTile side={side} key={i} />
      ))}
    </div>
  );
  const melds = (
    <MeldGroup
      melds={opponentMelds(game, player)}
      flowers={player.flowers}
      rotation={ROTATION[side]}
      hoveredTile={hoveredTile}
      setHoveredTile={setHoveredTile}
      stackGangs={compact}
      flowerCount={compact}
      tileSize={compact ? COMPACT_MELD_TILE : undefined}
    />
  );
  const compactClass = compact ? " opp--compact" : "";

  if (side === "top") {
    // Stretch the top panel across the felt's column to center its rack over the felt.
    return (
      <div className={`opp opp--top${compactClass}`}>
        {backs}
        {/* Reserve meld height even when empty so the first meld cannot move the felt. */}
        <div className="opp-meld-reserve">
          {melds}
        </div>
      </div>
    );
  }

  // Reserve side meld boxes before any meld is exposed; each side faces inward.
  return (
    <div className={`opp opp--${side}${compactClass}`}>
      <div className={`opp-row${side === "right" ? " opp-row--end" : ""}`}>
        {side === "left" ? (
          <>
            <div className="opp-meld-box">
              {melds}
            </div>
            {backs}
          </>
        ) : (
          <>
            {backs}
            <div className="opp-meld-box">
              {melds}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
