import {
  flowerName,
  fullHandCounts,
  getLegalActions,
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
} from "@mahjong/rules-engine";
import { HUMAN_SEAT, useGame } from "./useGame";
import { TILE_BACK, tileImage } from "./tileArt";
import "./App.css";

type Side = "top" | "left" | "right" | "bottom";

const SIDES: Record<Side, { seat: Seat; rotation: number; vertical: boolean }> = {
  top: { seat: 2, rotation: 180, vertical: false },
  left: { seat: 3, rotation: 90, vertical: true },
  right: { seat: 1, rotation: 270, vertical: true },
  bottom: { seat: 0, rotation: 0, vertical: false },
};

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

function Tile({
  tile,
  faceDown = false,
  onClick,
  highlighted = false,
  rotation = 0,
}: {
  tile: TileId;
  faceDown?: boolean;
  onClick?: () => void;
  highlighted?: boolean;
  rotation?: number;
}) {
  const base = `tile${faceDown ? " tile--back" : ""}${highlighted ? " tile--highlight" : ""}`;
  const rotateClass =
    rotation === 180
      ? " tile--rot180"
      : rotation === 90
        ? " tile--rot90"
        : rotation === 270
          ? " tile--rot270"
          : "";

  const button = (
    <button
      type="button"
      className={`${base}${rotateClass}`}
      onClick={onClick}
      disabled={!onClick}
      aria-label={faceDown ? "concealed tile" : tileToString(tile)}
    >
      <img
        src={faceDown ? TILE_BACK : tileImage(tile)}
        alt={faceDown ? "" : tileToString(tile)}
        draggable={false}
      />
    </button>
  );

  if (rotation === 90 || rotation === 270) {
    return <span className={`tile-wrap tile-wrap--${rotation}`}>{button}</span>;
  }
  return button;
}

function MeldGroup({ melds, rotation }: { melds: MeldedSet[]; rotation: number }) {
  return (
    <div className="melds">
      {melds.map((meld, i) => (
        <span className="meld" key={i}>
          {meld.tiles.map((tile, j) => (
            <Tile tile={tile} key={j} rotation={rotation} />
          ))}
        </span>
      ))}
    </div>
  );
}

function DiscardWall({
  zone,
  tiles,
  lastInPlay,
}: {
  zone: Side;
  tiles: TileId[];
  lastInPlay: boolean;
}) {
  return (
    <div className={`discard-wall pool--${zone}`}>
      {tiles.map((tile, i) => (
        <Tile
          tile={tile}
          key={i}
          highlighted={lastInPlay && i === tiles.length - 1}
        />
      ))}
    </div>
  );
}

function SeatPanel({
  side,
  game,
  onDiscard,
}: {
  side: Side;
  game: GameState;
  onDiscard: (tile: TileId) => void;
}) {
  const { seat, rotation, vertical } = SIDES[side];
  const player = game.players[seat]!;
  const human = seat === HUMAN_SEAT;
  const isTurn =
    (game.phase === "draw" || game.phase === "discard") && game.current === seat;
  const tiles = human ? tilesFromCounts(player.concealed) : [];

  return (
    <div className={`seat seat--${side}${isTurn ? " seat--active" : ""}`}>
      <div className="seat-head">
        <span className="wind">{human ? "Dong (you)" : seatLabel(seat)}</span>
        <span className="count">
          {concealedCount(player)}
          {player.flowers.length > 0 && ` · ${player.flowers.map(flowerName).join(" ")}`}
        </span>
      </div>
      {human ? (
        <div className="hand">
          {tiles.map((tile, i) => (
            <Tile
              tile={tile}
              key={i}
              onClick={
                game.phase === "discard" && game.current === HUMAN_SEAT
                  ? () => onDiscard(tile)
                  : undefined
              }
            />
          ))}
        </div>
      ) : (
        <div className={`backs${vertical ? " backs--vertical" : ""}`}>
          {Array.from({ length: concealedCount(player) }).map((_, i) => (
            <Tile tile={0} faceDown key={i} rotation={rotation} />
          ))}
        </div>
      )}
      <MeldGroup melds={player.melds} rotation={rotation} />
    </div>
  );
}

function WinBanner({
  game,
  onNext,
  onNewGame,
}: {
  game: GameState;
  onNext: () => void;
  onNewGame: () => void;
}) {
  const settlement = settleScore(game);
  if (game.phase === "draw-game") {
    return (
      <div className="overlay">
        <div className="card">
          <h2>Draw game</h2>
          <p>The wall is exhausted with no winner.</p>
          <div className="actions">
            <button type="button" onClick={onNext}>
              Next hand
            </button>
            <button type="button" className="button--ghost" onClick={onNewGame}>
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
    <div className="overlay">
      <div className="card">
        <h2>
          {seatLabel(game.winner)} won by {game.winnerType === "hu" ? "hu" : "zimo"}
        </h2>
        <div className="hand">
          {tilesFromCounts(counts).map((tile, i) => (
            <Tile tile={tile} key={i} />
          ))}
        </div>
        {score && (
          <div className="score">
            <div className="score-fan">
              Fan: {String(score.fan)}
              {settlement && <> · {settlement.points} points</>}
            </div>
            <ul>
              {score.entries.map((e, i) => (
                <li key={i}>
                  {e.name} <span className="score-val">{String(e.fan)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="actions">
          <button type="button" onClick={onNext}>
            Next hand
          </button>
          <button type="button" className="button--ghost" onClick={onNewGame}>
            New game
          </button>
        </div>
      </div>
    </div>
  );
}

function App() {
  const { game, dispatch, newGame, nextHand, startGame, config, setConfig, started } = useGame();

  if (!started) {
    return (
      <div className="setup">
        <header className="topbar">
          <div>
            <p className="eyebrow">Mahjong — Hong Kong rules</p>
            <h1>New game</h1>
          </div>
        </header>

        <div className="setup-card">
          <label>
            Minimum fan
            <select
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
          <label>
            <input
              type="checkbox"
              checked={config.useFlowers}
              onChange={(e) => setConfig({ ...config, useFlowers: e.target.checked })}
            />
            Flowers
          </label>
          <label>
            <input
              type="checkbox"
              checked={config.noFlowersBonus}
              onChange={(e) => setConfig({ ...config, noFlowersBonus: e.target.checked })}
            />
            No-flowers bonus
          </label>
          <button type="button" onClick={startGame}>
            Start game
          </button>
        </div>
      </div>
    );
  }

  const myClaim = game.phase === "claim" && game.pendingClaim?.seat === HUMAN_SEAT;
  const canZimo =
    game.phase === "discard" &&
    game.current === HUMAN_SEAT &&
    getLegalActions(game).some((a) => a.type === "zimo");
  const canFlowerWin =
    game.phase === "discard" &&
    game.current === HUMAN_SEAT &&
    getLegalActions(game).some((a) => a.type === "flower-win");

  let status: string;
  if (game.phase === "won") status = "Hand over";
  else if (game.phase === "draw-game") status = "Draw game";
  else if (myClaim) status = "You can claim — choose below";
  else if (game.phase === "claim") status = `${seatLabel(game.pendingClaim!.seat)} is deciding…`;
  else if (game.phase === "discard" && game.current === HUMAN_SEAT)
    status = "Choose a tile to discard";
  else status = `${seatLabel(game.current)}'s turn`;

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
  const gangActions =
    game.phase === "discard" && game.current === HUMAN_SEAT
      ? getLegalActions(game).filter((a) => a.type === "gang")
      : [];

  return (
    <>
      <div className="rotate-hint">Rotate your device for the best view</div>

      <header className="topbar">
        <div>
          <p className="eyebrow">Mahjong — Hong Kong rules</p>
          <h1>Hotseat vs. three bots</h1>
        </div>
        <div className="meta">
          <span>Wall: {tilesRemaining(game)} left</span>
          <span>Round {game.roundNumber}</span>
          <span className="scores">
            {game.scores.map((s, i) => (
              <span key={i}>
                {SEAT_WIND[i]} {s}
              </span>
            ))}
          </span>
        </div>
      </header>

      <div className="table">
        <SeatPanel side="top" game={game} onDiscard={(t) => dispatch({ type: "discard", tile: t })} />
        <SeatPanel side="left" game={game} onDiscard={(t) => dispatch({ type: "discard", tile: t })} />
        <SeatPanel side="right" game={game} onDiscard={(t) => dispatch({ type: "discard", tile: t })} />

        <div className="center">
          <DiscardWall zone="top" tiles={game.players[2]!.discards} lastInPlay={game.lastDiscard?.seat === 2} />
          <DiscardWall zone="left" tiles={game.players[3]!.discards} lastInPlay={game.lastDiscard?.seat === 3} />
          <DiscardWall zone="right" tiles={game.players[1]!.discards} lastInPlay={game.lastDiscard?.seat === 1} />
          <DiscardWall zone="bottom" tiles={game.players[0]!.discards} lastInPlay={game.lastDiscard?.seat === 0} />

          <div className="mid">
            <p className="status">{status}</p>
            {canZimo && (
              <button type="button" onClick={() => dispatch({ type: "zimo" })}>
                Declare win (zimo)
              </button>
            )}
            {canFlowerWin && (
              <button type="button" onClick={() => dispatch({ type: "flower-win" })}>
                Win (Flower Hand)
              </button>
            )}
            {gangActions.map((action, i) =>
              action.type === "gang" ? (
                <button
                  key={i}
                  type="button"
                  onClick={() => dispatch(action)}
                >
                  {action.added ? `Gang (add) ${tileToString(action.tile)}` : `Gang ${tileToString(action.tile)}`}
                </button>
              ) : null,
            )}
            {myClaim && (
              <div className="claims">
                <button
                  type="button"
                  onClick={() => claimActions[0] && dispatch(claimActions[0])}
                >
                  {claimButtonLabel}
                </button>
                {passAction && (
                  <button
                    type="button"
                    className="button--ghost"
                    onClick={() => dispatch(passAction)}
                  >
                    Pass
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <SeatPanel side="bottom" game={game} onDiscard={(t) => dispatch({ type: "discard", tile: t })} />
      </div>

      <footer className="footer">
        <button type="button" className="button--ghost" onClick={newGame}>
          New game
        </button>
      </footer>

      <WinBanner game={game} onNext={nextHand} onNewGame={newGame} />
    </>
  );
}

export default App;
