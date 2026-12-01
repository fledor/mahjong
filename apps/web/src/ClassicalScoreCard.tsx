import { fullHandCounts, type ClassicalEntry, type ClassicalHandScore, type ClassicalSettlement, type GameState, type Seat } from "@mahjong/rules-engine";
import type { LobbySeat } from "@mahjong/protocol";
import { useState } from "react";
import { CLASSICAL_PATTERN_INFO } from "./classicalReferenceData";
import { classicalEntryValue } from "./classicalDisplay";
import { tilesFromCounts } from "./handUtils";
import { WinningPatternTooltip } from "./PatternTooltip";
import { seatDisplayName } from "./seats";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";

function Formula({ score, limit }: { score: ClassicalHandScore; limit: number }) {
  if (score.limitHand) return <span>Limit hand</span>;
  return (
    <span>
      {score.points} points{score.doubles > 0 ? ` × ${2 ** score.doubles}` : ""}
      {score.raw > limit ? ` (capped at ${limit})` : ""}
    </span>
  );
}

function EntryRows({ entries, active, onActive }: { entries: ClassicalEntry[]; active?: number | null; onActive?: (index: number | null) => void }) {
  return (
    <ul>
      {entries.map((entry, i) => {
        const info = CLASSICAL_PATTERN_INFO[entry.name];
        return (
          <li key={i} className="win-fan-entry">
            <button
              type="button"
              className="win-fan-trigger"
              onMouseEnter={() => onActive?.(i)}
              onMouseLeave={() => onActive?.(null)}
              onFocus={() => onActive?.(i)}
              onBlur={() => onActive?.(null)}
              onClick={() => onActive?.(active === i ? null : i)}
            >
              <span>{entry.name}</span>
              <span className="win-val">{classicalEntryValue(entry)}</span>
            </button>
            {active === i && info && <WinningPatternTooltip {...info} />}
          </li>
        );
      })}
    </ul>
  );
}

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}`;

/* One player's row: hand total and net result. A losing hand opens to show its tiles and scoring. */
function PlayerRow({ game, seat, score, delta, name, limit, isWinner, isMe }: {
  game: GameState;
  seat: Seat;
  score: ClassicalHandScore;
  delta: number;
  name: string;
  limit: number;
  isWinner: boolean;
  isMe: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [activeEntry, setActiveEntry] = useState<number | null>(null);
  const player = game.players[seat]!;
  const tiles = [...tilesFromCounts(fullHandCounts(player)), ...player.flowers];
  const cells = (
    <>
      <span className="classical-row-name">{name}{!isWinner && <small> {open ? "▴" : "▾"}</small>}</span>
      <span className="win-val">{score.total}</span>
      <span className="win-val classical-row-net">{signed(delta)}</span>
    </>
  );
  return (
    <li className={`win-payment${isMe ? " win-payment-total" : ""}`}>
      {isWinner ? <div className="classical-row">{cells}</div> : (
        <button type="button" className="classical-row classical-row--button" aria-expanded={open} onClick={() => setOpen(!open)}>{cells}</button>
      )}
      {open && (
        <div className="classical-losing-hand">
          <div className="classical-hand-tiles">
            {tiles.map((tile, i) => <Tile face={tileFace(tile)} w={22} h={31} key={i} />)}
          </div>
          {score.entries.length > 0 ? (
            <>
              <EntryRows entries={score.entries} active={activeEntry} onActive={setActiveEntry} />
              {score.raw !== score.points && (
                <div className="win-payment-line"><Formula score={score} limit={limit} /><span className="win-val">= {score.total}</span></div>
              )}
            </>
          ) : <p className="classical-note">No scoring sets.</p>}
        </div>
      )}
    </li>
  );
}

/* The payments to the winner, then those between the other players. */
function Payments({ settlement, name }: { settlement: ClassicalSettlement; name: (seat: Seat) => string }) {
  return (
    <ul>
      {settlement.payments.map((p, i) => (
        <li key={i} className="win-payment">
          <div className="win-payment-line">
            <span>{name(p.from)} → {name(p.to)}</span>
            <span className="win-val">{p.points}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ClassicalScoreCard({ game, settlement, mySeat, lobbySeats, activeEntry, onActiveEntry }: {
  game: GameState;
  settlement: ClassicalSettlement;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  activeEntry: number | null;
  onActiveEntry: (index: number | null) => void;
}) {
  const [showPayments, setShowPayments] = useState(false);
  if (game.ruleset !== "classical") return null;
  const { winner, hands, deltas } = settlement;
  const limit = game.classical.limit;
  const name = (seat: Seat) => `${seatDisplayName(seat, mySeat, lobbySeats)}${seat === game.dealer ? " (East)" : ""}`;
  const score = hands[winner]!;
  const order = [winner, ...([1, 2, 3] as const).map((step) => ((winner + step) % 4) as Seat)];
  return (
    <div className="win-score">
      <div className="win-fan">{score.limitHand ?? `${score.total} points`}</div>
      <EntryRows entries={score.entries} active={activeEntry} onActive={onActiveEntry} />
      {score.raw !== score.points && (
        <ul className="win-base">
          <li>
            <Formula score={score} limit={limit} />
            <span className="win-val">= {score.total}</span>
          </li>
        </ul>
      )}
      <div className="classical-row classical-row--head">
        <span className="classical-row-name">Player</span><span>Hand</span><span>Result</span>
      </div>
      <ul className="classical-table">
        {order.map((seat) => (
          <PlayerRow key={seat} game={game} seat={seat} score={hands[seat]!} delta={deltas[seat]!} name={name(seat)} limit={limit}
            isWinner={seat === winner} isMe={seat === mySeat} />
        ))}
      </ul>
      <p className="classical-note">Losers also pay each other the difference between their hands. Every payment with East is doubled.</p>
      <button type="button" className="classical-payments-toggle" aria-expanded={showPayments} onClick={() => setShowPayments(!showPayments)}>
        {showPayments ? "Hide payments ▴" : "Show payments ▾"}
      </button>
      {showPayments && <Payments settlement={settlement} name={name} />}
    </div>
  );
}
