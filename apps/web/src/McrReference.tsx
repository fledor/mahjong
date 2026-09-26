import { useState } from "react";
import { MCR_PATTERNS, MCR_EXAMPLES, MCR_DESCRIPTIONS, parseTile } from "@mahjong/rules-engine";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";

const PATTERNS_ASCENDING = [...MCR_PATTERNS].sort((a, b) => a[2] - b[2]);

export function McrReference() {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);
  return <div className="mcr-reference">
    <p>Eight points are required before flowers. Patterns add points; included or reused combinations do not count twice.</p>
    <label>Find a pattern<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Name or points" /></label>
    <ul className="rules-list mcr-pattern-list" aria-label="Scoring patterns">
      {PATTERNS_ASCENDING.filter(([, name, points]) => `${name} ${points}`.toLowerCase().includes(query.toLowerCase())).map(([id, name, points]) => {
        const example = MCR_EXAMPLES.find(([key]) => key === id)!;
        const concealed = example[1].split("/")[0]!.trim().split(/\s+/);
        const winningIndex = concealed.lastIndexOf(example[2] ?? concealed.at(-1)!);
        return <li key={id}>
          <button type="button" className="win-fan-trigger" aria-expanded={expanded === id} onClick={() => setExpanded(expanded === id ? null : id)}>
            <span>{name}</span><span className="win-val">{points}</span>
          </button>
          {expanded === id && <div className="mcr-example">
            <p>{MCR_DESCRIPTIONS[id]}</p>
            <p>Example hand. First group: concealed tiles; following groups: declared melds.</p>
            <div className="win-hand">{example[1].split("/").map((group, index) => <span className="meld" key={index}>
              {group.includes("!") && <small>Concealed gang</small>}
              {group.replace("!", "").trim().split(/\s+/).map((value, i) => <Tile key={i} face={tileFace(parseTile(value))} w={22} h={30} highlight={index === 0 && i === winningIndex} />)}
            </span>)}</div>
            {example[3]?.selfDrawn && <p>Win by self-draw.</p>}
            {example[3]?.lastDraw && <p>Win on the last wall tile or its discard.</p>}
            {example[3]?.replacementWin && <p>Win directly on a gang replacement.</p>}
            {example[3]?.robbingGang && <p>Win on another player's promotion of a peng to a gang.</p>}
            {example[3]?.lastTile && <p>The other three copies of the winning tile are public.</p>}
            {example[3]?.flowers && <p>One revealed flower adds one point after qualification.</p>}
            {(id === "seat-wind" || id === "prevalent-wind") && <p>Seat wind: South. Round wind: West.</p>}
          </div>}
        </li>;
      })}
    </ul>
  </div>;
}
