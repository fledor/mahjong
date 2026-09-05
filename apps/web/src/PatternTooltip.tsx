import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import type { WaitInfo } from "@mahjong/rules-engine";
import type { PatternInfo } from "./referenceData";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
const PATTERN_FILLER_STYLE: CSSProperties = { filter: "grayscale(1) brightness(0.6)", opacity: 0.7 };

function useTooltipFit(
  ref: RefObject<HTMLDivElement | null>,
  flippable: boolean,
): { flipped: boolean; shiftX: number } {
  const [flipped, setFlipped] = useState(false);
  const [shiftX, setShiftX] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    if (flippable) {
      let boundaryBottom = window.innerHeight;
      let node = el.parentElement;
      while (node) {
        const style = getComputedStyle(node);
        if (style.overflowY === "auto" || style.overflowY === "scroll") {
          boundaryBottom = Math.min(boundaryBottom, node.getBoundingClientRect().bottom);
          break;
        }
        node = node.parentElement;
      }
      if (rect.bottom > boundaryBottom - margin) setFlipped(true);
    }
    if (rect.left < margin) setShiftX(margin - rect.left);
    else if (rect.right > window.innerWidth - margin) setShiftX(window.innerWidth - margin - rect.right);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { flipped, shiftX };
}

function PatternContent({ tiles, fillerTiles = [], description }: PatternInfo) {
  return (
    <>
      {tiles.length > 0 && (
        <div className="pattern-tooltip-tiles">
          {tiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={22} h={30} key={`t${i}`} />
          ))}
          {fillerTiles.map((tile, i) => (
            <Tile face={tileFace(tile)} w={22} h={30} key={`f${i}`} style={PATTERN_FILLER_STYLE} />
          ))}
        </div>
      )}
      <p className="pattern-tooltip-desc">{description}</p>
    </>
  );
}

export function PatternTooltip({
  tiles,
  fillerTiles = [],
  description,
  placement = "left",
}: PatternInfo & { placement?: "left" | "below" | "below-center" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { flipped, shiftX } = useTooltipFit(ref, placement === "below" || placement === "below-center");
  const effectivePlacement = flipped
    ? placement === "below"
      ? "above"
      : "above-center"
    : placement;
  const placementClass =
    effectivePlacement === "below"
      ? " pattern-tooltip--below"
      : effectivePlacement === "below-center"
        ? " pattern-tooltip--below-center"
        : effectivePlacement === "above"
          ? " pattern-tooltip--above"
          : effectivePlacement === "above-center"
            ? " pattern-tooltip--above-center"
            : "";
  return (
    <div
      ref={ref}
      className={`pattern-tooltip${placementClass}`}
      style={shiftX ? { marginLeft: shiftX } : undefined}
    >
      <PatternContent tiles={tiles} fillerTiles={fillerTiles} description={description} />
    </div>
  );
}

/* Use in-flow details on mobile so examples cannot extend off the sheet's edge. */
export function InlinePatternDetail({
  tiles,
  fillerTiles = [],
  description,
  onToggle,
}: PatternInfo & { onToggle: () => void }) {
  return (
    <li className="rules-row-detail" onClick={onToggle}>
      <PatternContent tiles={tiles} fillerTiles={fillerTiles} description={description} />
    </li>
  );
}

/* Open hand hints upward because the hand sits at the bottom of the viewport. */
export function WaitsTooltip({ waits }: { waits: WaitInfo[] }) {
  const sorted = [...waits].sort((a, b) => a.tile - b.tile);
  return (
    <div className="pattern-tooltip pattern-tooltip--above-center">
      <p className="pattern-tooltip-desc waits-tooltip-title">Waiting on</p>
      <div className="waits-tooltip-rows">
        {sorted.map((wait) => (
          <div className="waits-tooltip-row" key={wait.tile}>
            <Tile face={tileFace(wait.tile)} w={22} h={30} />
            <span className="waits-tooltip-remaining">×{wait.remaining} left</span>
            <span className="waits-tooltip-fan">
              {wait.fan === null ? "—" : wait.fan === "limit" ? "LIMIT" : `${wait.fan} fan`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
