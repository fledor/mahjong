import { type GameState, type Seat, type TileId } from "@mahjong/rules-engine";
import { type LobbySeat } from "@mahjong/protocol";
import { ROTATION, type Side } from "./boardMath";
import { concealedCount } from "./handUtils";
import { seatForSide, seatDisplayName } from "./seats";
import { WindBadge, BackTile, MeldGroup } from "./BoardPieces";

export function OpponentPanel({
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
