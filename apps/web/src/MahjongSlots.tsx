import { useEffect, useState } from "react";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { PatternTooltip } from "./PatternTooltip";
import { mcrPatternInfo } from "./mcrReferenceData";
import { spinMahjongHand } from "./slotMachine";
import { playDiscardSound } from "./sound";
import { useIsMobile } from "./useViewport";
import "./MahjongSlots.css";

const windLabel = { dong: "East", nan: "South", xi: "West", bei: "North" };

const makeReels = () => Array.from({ length: 14 }, () => Array.from({ length: 5 }, () => Math.floor(Math.random() * 34)));

export function MahjongSlots({ onBack, muted, onToggleMuted }: { onBack: () => void; muted: boolean; onToggleMuted: () => void }) {
  const [phase, setPhase] = useState<"rolling" | "settling" | "scored">("rolling");
  const [reels, setReels] = useState(makeReels);
  const [result, setResult] = useState<ReturnType<typeof spinMahjongHand> | null>(null);
  const [stopped, setStopped] = useState(0);
  const [total, setTotal] = useState(0);
  const [spins, setSpins] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    try {
      const saved = Number(localStorage.getItem("mahjong-slots-high-score"));
      return Number.isFinite(saved) && saved > 0 ? saved : 0;
    } catch { return 0; }
  });
  useEffect(() => {
    try { localStorage.setItem("mahjong-slots-high-score", String(highScore)); } catch { /* Storage can be unavailable in private browsing. */ }
  }, [highScore]);
  const [activePattern, setActivePattern] = useState<string | null>(null);
  // Phones use smaller tiles: two rows of seven in portrait, one row of fourteen in landscape.
  const compact = useIsMobile();
  const tile = compact ? { w: 38, h: 54 } : { w: 48, h: 68 };

  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape") onBack();
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [onBack]);

  useEffect(() => {
    if (phase !== "settling" || !result) return;
    const timers = Array.from({ length: 14 }, (_, index) => window.setTimeout(() => {
      setStopped(index + 1);
      if (index % 3 === 0) playDiscardSound();
      if (index === 13) {
        setTotal(value => value + result.points);
        setHighScore(value => Math.max(value, result.points));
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

  return <main className={`slots-page${compact ? " slots-page--compact" : ""}`}>
    <div className="crt-overlay" />
    <div className="slots-topbar">
      <button className="btn-pixel btn-pixel--sm" onClick={onBack}>Back to Mahjong</button>
      <button className="about-button" onClick={onToggleMuted}>{muted ? "Muted" : "Sound"}</button>
    </div>
    <section className="slots-machine" aria-label="Mahjong slot machine">
      <header className="slots-marquee"><h1>MAHJONG SLOTS</h1></header>
      <div className="slots-meters"><div><span>Total points</span><strong>{total}</strong></div><div><span>High score</span><strong>{highScore}</strong></div><div><span>Spins</span><strong>{spins}</strong></div></div>
      <div className={`slots-reels slots-reels--${phase}`} aria-label="Slot machine tiles" aria-busy={phase !== "scored"}>
        {reels.map((faces, index) => <div className={`slots-reel${index < stopped ? " slots-reel--stopped" : ""}${result?.exposed[index] && index < stopped ? " slots-reel--exposed" : ""}`} key={index}>
          {result && index < stopped ? <Tile face={tileFace(result.tiles[index]!)} w={tile.w} h={tile.h} /> : <div className="slots-reel-track" style={{ animationDelay: `${-index * 0.037}s`, animationDuration: `${0.38 + index % 4 * 0.06}s` }}>
            {[...faces, faces[0]!].map((face, position) => <Tile key={position} face={tileFace(face)} w={tile.w} h={tile.h} />)}
          </div>}
        </div>)}
      </div>
      <div className="slots-controls">
        <output aria-live="polite">{phase === "rolling" ? "" : phase === "settling" ? "Tiles falling into place…" : result!.points ? `+${result!.points} points` : `${result!.score.qualifyingPoints} points — needs 8 to score`}</output>
        {phase === "scored" ? <button className="btn-pixel slots-spin" onClick={spin}>Spin again</button> : <button className="btn-pixel slots-stop" onClick={stop} disabled={phase === "settling"}>{phase === "settling" ? "Stopping…" : "Stop tiles"}</button>}
      </div>
      {phase === "scored" && result && <div className="slots-score">
        <div className="rules-title">{result.points ? "WINNING SHAPES" : "THIS HAND"}</div>
        <ul className="rules-list">{result.score.entries.map((entry, index) => <li className="rules-row" key={`${entry.id}-${index}`}>
          <button className="win-fan-trigger" onMouseEnter={() => setActivePattern(entry.id)} onMouseLeave={() => setActivePattern(null)} onFocus={() => setActivePattern(entry.id)} onBlur={() => setActivePattern(null)} onClick={() => setActivePattern(activePattern === entry.id ? null : entry.id)}><span className="rules-name">{entry.name}</span><span className="rules-fan">{entry.points}</span></button>
          {activePattern === entry.id && <PatternTooltip {...mcrPatternInfo(entry.id)} placement="below" />}
        </li>)}</ul>
      </div>}
      <footer className="slots-footer">MCR scoring · 8 points to win · No flowers{result && <><br />{result.context.selfDrawn ? "Self-draw" : "Discard"} · {windLabel[result.context.seatWind]} seat · {windLabel[result.context.prevalentWind]} round</>}</footer>
    </section>
  </main>;
}
