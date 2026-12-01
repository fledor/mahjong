import { evidenceIndices } from "./winningPattern";
import { ClassicalScoreCard } from "./ClassicalScoreCard";
import { WinningPatternTooltip } from "./PatternTooltip";
import { PATTERN_INFO } from "./referenceData";
import { mcrPatternInfo } from "./mcrReferenceData";
import { useFitScale } from "./useViewport";
import { fullHandCounts, nextHandConfig, scoreWinner, scoreMcrWinner, settleScore, wenzhouSettlement, type GameState, type Seat, type WenzhouSettlement } from "@mahjong/rules-engine";
import { type LobbySeat, type NextHandReadiness } from "@mahjong/protocol";
import { useCallback, useRef, useState } from "react";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { tilesFromCounts } from "./handUtils";
import { seatDisplayName } from "./seats";

/* Online, the next hand starts once every connected player has asked for it. */
function NextHandButton({ readiness, mySeat, onNext }: { readiness?: NextHandReadiness | null; mySeat: Seat; onNext: () => void }) {
  const total = readiness ? readiness.ready.length + readiness.waiting.length : 0;
  const count = total > 1 ? ` (${readiness!.ready.length}/${total})` : "";
  if (readiness?.ready.includes(mySeat)) {
    return <button type="button" className="btn-pixel" disabled>Waiting for players{count}</button>;
  }
  return <button type="button" className="btn-pixel" onClick={onNext}>Next hand{count}</button>;
}

/* How a Wenzhou hand settled under scoring tiers: the tier and stake, the hand's payments, and the
 * Caishen Qian and Dingdi side payments. */
function WenzhouBreakdown({ game, settlement, mySeat, lobbySeats }: {
  game: GameState;
  settlement: WenzhouSettlement;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
}) {
  const name = (seat: Seat) => seatDisplayName(seat, mySeat, lobbySeats);
  const { tier, stake, maidi, payments, sanBeiSeats, caishen, caishenPerJoker, dingdi } = settlement;
  const holders = caishen?.filter((holder) => holder.jokers > 0) ?? [];
  const win = game.win;
  if (!(tier && win) && holders.length === 0 && dingdi.length === 0) return null;
  return (
    <div className="win-score">
      {tier && win && (
        <>
          <div className="win-fan">{tier.name} ({tier.multiplier}×)</div>
          <ul className="win-base">
            <li><span>{tier.reason}</span></li>
            <li>
              <span>Stake {stake}{maidi ? " incl. Maidi" : ""} × {tier.multiplier}</span>
              <span className="win-val">= {stake * tier.multiplier} points</span>
            </li>
          </ul>
          <div className="win-subheading">Payments to {name(win.seat)}</div>
          <ul>
            {payments.map((payment) => (
              <li key={payment.seat} className="win-payment">
                <div className="win-payment-line">
                  <span>
                    {name(payment.seat)}
                    <small>{sanBeiSeats.length > 0 ? " · San Bei, liable" : win.type === "hu" ? " · discard" : " · self-draw"}</small>
                  </span>
                  <span className="win-val">-{payment.points} points</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {holders.length > 0 && (
        <>
          <div className="win-subheading">Caishen Qian · {caishenPerJoker} per joker from each seat</div>
          <ul>
            {holders.map((holder) => (
              <li key={holder.seat} className="win-payment">
                <div className="win-payment-line">
                  <span>{name(holder.seat)}<small> · {holder.jokers} {holder.jokers === 1 ? "joker" : "jokers"}</small></span>
                  <span className="win-val">+{holder.jokers * caishenPerJoker * 3} points</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {dingdi.length > 0 && (
        <>
          <div className="win-subheading">Dingdi · against the dealer</div>
          <ul>
            {dingdi.map((payment) => (
              <li key={payment.seat} className="win-payment">
                <div className="win-payment-line">
                  <span>{name(payment.seat)}</span>
                  <span className="win-val">{payment.points > 0 ? "+" : "−"}{Math.abs(payment.points)} points</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

const WIN_TILE_MAX_W = 40;
const WIN_TILE_GAP = 6;
const WIN_TILES_PER_ROW = 7;

/* The winning hand's tile width: 40px, shrunk on narrow cards so at least seven fit per row. */
function useWinTileWidth(): { attach: (el: HTMLDivElement | null) => void; w: number } {
  const [w, setW] = useState(WIN_TILE_MAX_W);
  const observer = useRef<ResizeObserver | null>(null);
  const attach = useCallback((el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    const fit = () => setW(Math.min(WIN_TILE_MAX_W, Math.floor((el.clientWidth - WIN_TILE_GAP * (WIN_TILES_PER_ROW - 1)) / WIN_TILES_PER_ROW)));
    fit();
    observer.current = new ResizeObserver(fit);
    observer.current.observe(el);
  }, []);
  return { attach, w };
}

export function WinBanner({
  game,
  mySeat,
  lobbySeats,
  nextHandReadiness,
  onNext,
  onNewGame,
  onBackToLobby,
  gameOver,
  tutorialFinish,
}: {
  game: GameState;
  mySeat: Seat;
  lobbySeats?: (LobbySeat | null)[];
  nextHandReadiness?: NextHandReadiness | null;
  onNext: () => void;
  onNewGame: () => void;
  /* Online only: after the match, returns the room to its lobby for a rematch. */
  onBackToLobby?: () => void;
  gameOver: boolean;
  /* Replaces the hand-end actions; they stay hidden until the tutorial reaches its last step. */
  tutorialFinish?: { visible: boolean; onPlaySolo: () => void; onMenu: () => void };
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const { attach: attachWinHand, w: winTileW } = useWinTileWidth();
  useFitScale(cardRef, true, 16);
  const [activeFan, setActiveFan] = useState<number | null>(null);
  const [hoveredMcrFan, setHoveredMcrFan] = useState<number | null>(null);
  const settled = settleScore(game);
  // Classical has its own score card; `settlement` covers Hong Kong and MCR.
  const classical = settled?.ruleset === "classical" ? settled : null;
  const settlement = settled?.ruleset === "classical" ? null : settled;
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
  // Simplified Wenzhou displays win counts; scoring tiers use point totals.
  const scoringTiers = game.ruleset === "wenzhou" && game.wenzhou.rules.scoringTiers;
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
  const wenzhou = wenzhouSettlement(game);
  const wenzhouBreakdown = wenzhou && <WenzhouBreakdown game={game} settlement={wenzhou} mySeat={mySeat} lobbySeats={lobbySeats} />;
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
          {wenzhouBreakdown}
          {!gameOver && wenzhouTally}
          {finalStandings}
          <div className="win-actions">
            {!gameOver && <NextHandButton readiness={nextHandReadiness} mySeat={mySeat} onNext={onNext} />}
            {gameOver && onBackToLobby && (
              <button type="button" className="btn-pixel" onClick={onBackToLobby}>
                Back to lobby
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
  const { win } = game;
  if (game.phase !== "won" || !win) return null;
  const hongKong = game.ruleset === "hongkong" ? game.hongKong : null;
  const score = scoreWinner(game);
  const mcrScore = scoreMcrWinner(game);
  const counts = fullHandCounts(game.players[win.seat]!);
  if (win.type === "hu" && win.tile !== null) counts[win.tile]!++;
  const winHandTiles = [...(mcrScore ? mcrScore.decomposition.groups.flatMap(group => group.tiles) : tilesFromCounts(counts)), ...game.players[win.seat]!.flowers];
  const winningTileIndex = win.tile === null ? -1 : mcrScore
    ? mcrScore.decomposition.groups.slice(0, mcrScore.winningGroup).reduce((sum, group) => sum + group.tiles.length, 0) + mcrScore.decomposition.groups[mcrScore.winningGroup]!.tiles.indexOf(win.tile)
    : winHandTiles.indexOf(win.tile);
  const activeEntry = activeFan === null ? null : classical ? classical.hands[win.seat]!.entries[activeFan] : score?.entries[activeFan];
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
  })() : activeEntry ? evidenceIndices(winHandTiles, activeEntry.tiles) : null;
  return (
    <div className="win-overlay">
      <div className="win-card win-card--won" ref={cardRef}>
        <h2>
          {seatDisplayName(win.seat, mySeat, lobbySeats)} won!{win.type === "zimo" ? " (self-draw)" : ""}
        </h2>
        <div className="win-hand" ref={attachWinHand}>
          {winHandTiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={winTileW} h={Math.round(winTileW * 1.4)} key={i}
              highlight={relevantTiles ? relevantTiles.has(i) : i === winningTileIndex}
              style={relevantTiles && !relevantTiles.has(i) ? { filter: "grayscale(1) brightness(.6)", opacity: .6 } : undefined} />
          ))}
        </div>
        {score && hongKong && (
          <div className="win-score">
            <div className="win-fan">
              {score.fan === "limit" ? "Limit hand" : `${score.fan} fan`}
            </div>
            <ul>
              {score.entries.map((e, i) => {
                const info = PATTERN_INFO[e.name] ?? (e.name.endsWith(" Dragon") ? PATTERN_INFO["Dragon Peng"] :
                  e.name === "Consecutive Dealer" ? { tiles: [], description: "One extra fan for each consecutive hand the dealer retains the deal." } : null);
                return (
                  <li key={i} className="win-fan-entry">
                    <button type="button" className="win-fan-trigger"
                      onMouseEnter={() => setActiveFan(i)} onMouseLeave={() => setActiveFan(null)}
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
                          {score.fan} fan · {hongKong.halfSpicy ? "half spicy" : "full spicy"}: {hongKong.halfSpicy && score.fan > 4 ? (
                            <>16 × 2<sup>{Math.floor((score.fan - 4) / 2)}</sup>{score.fan % 2 === 0 ? "" : " × 1.5"}</>
                          ) : <>2<sup>{score.fan}</sup></>}
                        </>
                      )}
                      {settlement.base === 2 ** hongKong.fanCap ? " (capped)" : ""}
                    </span>
                    <span className="win-val">= {settlement.base} points</span>
                  </li>
                  {settlement.base === 2 ** hongKong.fanCap && <li>
                    <span>{hongKong.fanCap}-fan cap</span>
                    <span className="win-val">{2 ** hongKong.fanCap} points</span>
                  </li>}
                </ul>
                <div className="win-subheading">Payments to {seatDisplayName(win.seat, mySeat, lobbySeats)}</div>
                <ul>
                  {settlement.payments.map((p) => (
                    <li key={p.seat} className="win-payment">
                      <div className="win-payment-line">
                        <span>
                          {seatDisplayName(p.seat, mySeat, lobbySeats)}
                          <small>{win.type === "hu" ? " · discard, double" : " · self-draw"}</small>
                        </span>
                        <span className="win-val">-{p.points} points</span>
                      </div>
                    </li>
                  ))}
                  <li className="win-payment-total">
                    <span>{win.seat === mySeat ? "You receive" : `${seatDisplayName(win.seat, mySeat, lobbySeats)} receives`}</span>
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
          {settlement && <><div className="win-subheading">Payments to {seatDisplayName(win.seat, mySeat, lobbySeats)}</div>
            <ul>{settlement.payments.map(payment => <li key={payment.seat} className="win-payment">
              <div className="win-payment-line"><span>{seatDisplayName(payment.seat, mySeat, lobbySeats)}{win.type === "hu" && payment.seat === win.discarder ? " · winning discard" : ""}</span><span className="win-val">−{payment.points}</span></div>
              <div className="win-payment-line"><small>8 base{payment.points > 8 ? ` + ${mcrScore.totalPoints} hand` : ""}</small></div>
            </li>)}<li><span>{win.seat === mySeat ? "You receive" : `${seatDisplayName(win.seat, mySeat, lobbySeats)} receives`}</span><span className="win-val">+{settlement.points}</span></li></ul>
          </>}
        </div>}
        {classical && (
          <ClassicalScoreCard game={game} settlement={classical} mySeat={mySeat} lobbySeats={lobbySeats} activeEntry={activeFan} onActiveEntry={setActiveFan} />
        )}
        {wenzhouBreakdown}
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
            {!gameOver && <NextHandButton readiness={nextHandReadiness} mySeat={mySeat} onNext={onNext} />}
            {gameOver && onBackToLobby && (
              <button type="button" className="btn-pixel" onClick={onBackToLobby}>
                Back to lobby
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
