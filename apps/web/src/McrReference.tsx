import { Fragment, useState } from "react";
import { MCR_PATTERNS } from "@mahjong/rules-engine";
import { InlinePatternDetail, PatternTooltip } from "./PatternTooltip";
import { mcrPatternInfo } from "./mcrReferenceData";

const PATTERNS_ASCENDING = [...MCR_PATTERNS].sort((a, b) => a[2] - b[2]);

export function McrReference({ isMobile }: { isMobile: boolean }) {
  const [query, setQuery] = useState("");
  const [hovered, setHovered] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const active = hovered ?? pinned;
  return <div className="mcr-reference">
    <p>Eight points are required before flowers. Patterns add points; included or reused combinations do not count twice.</p>
    <label>Find a pattern<input type="search" value={query} onChange={event => { setQuery(event.target.value); setHovered(null); setPinned(null); }} placeholder="Name or points" /></label>
    <ul className="rules-list mcr-pattern-list" aria-label="Scoring patterns" onWheel={() => { if (!isMobile) setHovered(null); }}>
      {PATTERNS_ASCENDING.filter(([, name, points]) => `${name} ${points}`.toLowerCase().includes(query.toLowerCase())).map(([id, name, points]) => <Fragment key={id}>
        <li className="rules-row">
          <button type="button" className="win-fan-trigger" aria-expanded={active === id}
            onMouseEnter={() => { if (!isMobile) setHovered(id); }} onMouseMove={() => { if (!isMobile) setHovered(id); }} onMouseLeave={() => { if (!isMobile) setHovered(null); }}
            onFocus={() => { if (!isMobile) setHovered(id); }} onBlur={() => { if (!isMobile) setHovered(null); }}
            onClick={() => setPinned(pinned === id ? null : id)}>
            <span className="rules-name">{name}</span><span className="rules-fan">{points}</span>
          </button>
          {!isMobile && active === id && <PatternTooltip {...mcrPatternInfo(id)} placement="below" />}
        </li>
        {isMobile && active === id && <InlinePatternDetail {...mcrPatternInfo(id)} onToggle={() => setPinned(null)} />}
      </Fragment>)}
    </ul>
  </div>;
}
