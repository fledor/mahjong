import { useState } from "react";
import type { CatchMeld, CatchState } from "./tileCatch";
import { WinningPatternTooltip } from "./PatternTooltip";
import { PATTERN_INFO, type PatternInfo } from "./referenceData";
import { mcrPatternInfo } from "./mcrReferenceData";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";

const TILE_W = 26;
const TILE_H = 36;

function MeldTiles({ meld }: { meld: CatchMeld }) {
  return (
    <div className="catch-meld">
      {meld.tiles.map((tile, i) => <Tile key={i} face={tileFace(tile)} w={TILE_W} h={TILE_H} />)}
    </div>
  );
}

function hongKongInfo(name: string): PatternInfo | null {
  return PATTERN_INFO[name] ?? (name.endsWith(" Dragon") ? PATTERN_INFO["Dragon Peng"] ?? null : null);
}

function PatternList({ items }: { items: { key: string; name: string; info: PatternInfo | null }[] }) {
  const [active, setActive] = useState<string | null>(null);
  return (
    <div className="catch-patterns">
      {items.map(({ key, name, info }) => (
        <button
          key={key}
          type="button"
          className="catch-pattern"
          onMouseEnter={() => setActive(key)}
          onMouseLeave={() => setActive(null)}
          onFocus={() => setActive(key)}
          onBlur={() => setActive(null)}
        >
          {name}
          {active === key && info && <WinningPatternTooltip {...info} className="catch-tooltip" />}
        </button>
      ))}
    </div>
  );
}

export function CatchStrip({ state, best, onClear }: { state: CatchState; best: number; onClear: () => void }) {
  const { win } = state;
  const melds = win ? win.melds : state.melds;
  const flowers = win ? win.flowers : state.flowers;
  return (
    <output className={`catch-strip${win ? " catch-strip--won" : ""}`} aria-label="Caught tiles">
      <div className="catch-hand">
        {melds.map((meld, i) => <MeldTiles key={i} meld={meld} />)}
        {win?.pair != null && <MeldTiles meld={{ kind: "peng", tiles: [win.pair, win.pair] }} />}
        {flowers.length > 0 && (
          <div className={`catch-meld${melds.length > 0 ? " catch-flowers" : ""}`}>
            {flowers.map(tile => <Tile key={tile} face={tileFace(tile)} w={TILE_W} h={TILE_H} />)}
          </div>
        )}
      </div>
      {win && (
        <div className="catch-result">
          {win.mcr && (
            <div>
              <strong>MCR {win.mcr.points} points</strong>
              <PatternList items={win.mcr.entries.map((entry, i) => ({ key: `mcr${i}`, name: entry.name, info: mcrPatternInfo(entry.id) }))} />
            </div>
          )}
          {win.hongKong && (
            <div>
              <strong>Hong Kong {win.hongKong.fan === "limit" ? "limit" : `${win.hongKong.fan} fan`}</strong>
              <PatternList items={win.hongKong.names.map((name, i) => ({ key: `hk${i}`, name, info: hongKongInfo(name) }))} />
            </div>
          )}
          {best > 0 && <div className="catch-best">Best: {best} MCR points</div>}
        </div>
      )}
      <button type="button" className="catch-clear" aria-label="Clear caught tiles" onClick={onClear}>x</button>
    </output>
  );
}
