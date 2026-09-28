import { useEffect, useState } from "react";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { PatternTooltip } from "./PatternTooltip";
import { mcrPatternInfo } from "./mcrReferenceData";
import { spinMahjongHand } from "./slotMachine";
import { playDiscardSound } from "./sound";
import "./MahjongSlots.css";

const makeReels = () => Array.from({ length: 14 }, () => Array.from({ length: 5 }, () => Math.floor(Math.random() * 34)));

export function MahjongSlots({ onBack, muted, onToggleMuted }: { onBack: () => void; muted: boolean; onToggleMuted: () => void }) {
  const [phase, setPhase] = useState<"rolling" | "settling" | "scored">("rolling");
  const [reels, setReels] = useState(makeReels);
  const [result, setResult] = useState<ReturnType<typeof spinMahjongHand> | null>(null);
  const [stopped, setStopped] = useState(0);
  const [total, setTotal] = useState(0);
  const [spins, setSpins] = useState(0);
  const [activePattern, setActivePattern] = useState<string | null>(null);

  useEffect(() => {
    if (phase !== "settling" || !result) return;
    const timers = Array.from({ length: 14 }, (_, index) => window.setTimeout(() => {
      setStopped(index + 1);
      if (index % 3 === 0) playDiscardSound();
      if (index === 13) {
        setTotal(value => value + result.points);
        setSpins(value => value + 1);
        setPhase("scored");
      }
    }, 100 + index * 85));
    return () => timers.forEach(clearTimeout);
  }, [phase, result]);

  const spin = () => {
    setReels(makeReels());
    setResult(null);
    setStopped(0);
    setActivePattern(null);
    setPhase("rolling");
  };
  const stop = () => {
    if (phase !== "rolling") return;
    setResult(spinMahjongHand());
    setPhase("settling");
  };

  return <main className="slots-page">
    <div className="crt-overlay" />
    <div className="slots-topbar">
      <button className="btn-pixel btn-pixel--sm" onClick={onBack}>Back to Mahjong</button>
      <button className="about-button" onClick={onToggleMuted}>{muted ? "Muted" : "Sound"}</button>
    </div>
    <section className="slots-machine" aria-label="Mahjong slot machine">
      <header className="slots-marquee"><span className="slots-secret">THE EIGHTH CLICK</span><h1>MAHJONG SLOTS</h1><span>Fourteen tiles. One lucky hand.</span></header>
      <div className="slots-meters"><div><span>Total points</span><strong>{total}</strong></div><div><span>Spins</span><strong>{spins}</strong></div></div>
      <div className={`slots-reels slots-reels--${phase}`} aria-label="Slot machine tiles" aria-busy={phase !== "scored"}>
        {reels.map((faces, index) => <div className={`slots-reel${index < stopped ? " slots-reel--stopped" : ""}`} key={index}>
          {result && index < stopped ? <Tile face={tileFace(result.tiles[index]!)} w={48} h={68} /> : <div className="slots-reel-track" style={{ animationDelay: `${-index * 0.037}s`, animationDuration: `${0.38 + index % 4 * 0.06}s` }}>
            {[...faces, faces[0]!].map((tile, position) => <Tile key={position} face={tileFace(tile)} w={48} h={68} />)}
          </div>}
        </div>)}
      </div>
      <div className="slots-controls">
        <output aria-live="polite">{phase === "rolling" ? "Let them roll. Stop when you’re ready." : phase === "settling" ? "Tiles falling into place…" : result!.points ? `+${result!.points} points` : `${result!.score.qualifyingPoints} points — needs 8 to score`}</output>
        {phase === "scored" ? <button className="btn-pixel slots-spin" onClick={spin}>Spin again</button> : <button className="btn-pixel slots-stop" onClick={stop} disabled={phase === "settling"}>{phase === "settling" ? "Stopping…" : "Stop tiles"}</button>}
      </div>
      {phase === "scored" && result && <div className="slots-score">
        <div className="rules-title">{result.points ? "WINNING SHAPES" : "THIS HAND"}</div>
        <ul className="rules-list">{result.score.entries.map((entry, index) => <li className="rules-row" key={`${entry.id}-${index}`}>
          <button className="win-fan-trigger" onMouseEnter={() => setActivePattern(entry.id)} onMouseLeave={() => setActivePattern(null)} onFocus={() => setActivePattern(entry.id)} onBlur={() => setActivePattern(null)} onClick={() => setActivePattern(activePattern === entry.id ? null : entry.id)}><span className="rules-name">{entry.name}</span><span className="rules-fan">{entry.points}</span></button>
          {activePattern === entry.id && <PatternTooltip {...mcrPatternInfo(entry.id)} placement="below" />}
        </li>)}</ul>
      </div>}
      <footer className="slots-footer">MCR scoring · 8 points to win<br />Concealed self-draw · East seat &amp; round · No flowers</footer>
    </section>
  </main>;
}
