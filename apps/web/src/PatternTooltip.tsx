import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import type { TileId, WaitInfo } from "@mahjong/rules-engine";
import { classicalEntryValue } from "./classicalDisplay";
import type { PatternInfo } from "./referenceData";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
const PATTERN_FILLER_STYLE: CSSProperties = { filter: "grayscale(1) brightness(0.6)", opacity: 0.7 };

/* Below-placed tooltips portal to document.body at fixed coordinates so they can escape short
 * containers such as the settings popup. The first, invisible render uses the CSS anchor classes
 * to find the natural position; a layout effect measures it, flips above when it would overflow,
 * clamps it to the viewport, and switches to the portaled render. */
function usePortalPosition(
  ref: RefObject<HTMLDivElement | null>,
  enabled: boolean,
  currentClass: string,
  flippedClass: string,
): CSSProperties | null {
  const [style, setStyle] = useState<CSSProperties | null>(null);

  useLayoutEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const margin = 8;

    const belowRect = el.getBoundingClientRect();
    let rect = belowRect;
    if (belowRect.bottom > window.innerHeight - margin) {
      // Swap rather than add the class: both set top/bottom with equal specificity.
      el.classList.remove(currentClass);
      el.classList.add(flippedClass);
      rect = el.getBoundingClientRect();
      el.classList.remove(flippedClass);
      el.classList.add(currentClass);
    }

    let left = rect.left;
    let top = rect.top;
    if (left < margin) left = margin;
    else if (rect.right > window.innerWidth - margin) left -= rect.right - (window.innerWidth - margin);
    if (top < margin) top = margin;
    else if (rect.bottom > window.innerHeight - margin) top -= rect.bottom - (window.innerHeight - margin);
    // Reset the anchor classes' offsets and rise above every overlay.
    setStyle({ position: "fixed", left, top, right: "auto", margin: 0, transform: "none", zIndex: 10050 });
    // Measure once, after the invisible first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return style;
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
  const content = <PatternContent tiles={tiles} fillerTiles={fillerTiles} description={description} />;
  const currentClass = placement === "below" ? "pattern-tooltip--below" : "pattern-tooltip--below-center";
  const flippedClass = placement === "below" ? "pattern-tooltip--above" : "pattern-tooltip--above-center";
  const style = usePortalPosition(ref, placement !== "left", currentClass, flippedClass);

  if (placement === "left") {
    return (
      <div ref={ref} className="pattern-tooltip">
        {content}
      </div>
    );
  }

  if (!style) {
    // First pass: in the trigger's own DOM position (for the CSS anchor classes to place
    // naturally) but invisible, purely so the effect above can measure it before paint.
    return (
      <div ref={ref} className={`pattern-tooltip ${currentClass}`} style={{ visibility: "hidden" }}>
        {content}
      </div>
    );
  }

  return createPortal(
    <div className="pattern-tooltip" style={style}>
      {content}
    </div>,
    document.body,
  );
}

/* A tooltip below its trigger with custom content, kept inside the viewport like PatternTooltip.
 * The first measurement happens inside the trigger's possibly scaled container, so the portaled
 * tooltip is measured and clamped once more at its real size. */
export function PortalTooltip({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const portalRef = useRef<HTMLDivElement>(null);
  const position = usePortalPosition(ref, true, "pattern-tooltip--below", "pattern-tooltip--above");
  const [clamped, setClamped] = useState<CSSProperties | null>(null);

  useLayoutEffect(() => {
    const el = portalRef.current;
    if (!position || !el) return;
    const margin = 8;
    const rect = el.getBoundingClientRect();
    const left = Math.max(margin, Math.min(rect.left, window.innerWidth - rect.width - margin));
    const top = Math.max(margin, Math.min(rect.top, window.innerHeight - rect.height - margin));
    if (left !== rect.left || top !== rect.top) setClamped({ left, top });
  }, [position]);

  if (!position) {
    return (
      <div ref={ref} className="pattern-tooltip pattern-tooltip--below" style={{ ...style, visibility: "hidden" }}>
        {children}
      </div>
    );
  }
  return createPortal(
    <div ref={portalRef} className="pattern-tooltip" style={{ ...style, ...position, ...clamped }}>
      {children}
    </div>,
    document.body,
  );
}

export function WinningPatternTooltip({ className = "", ...info }: PatternInfo & { className?: string }) {
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<CSSProperties>({ visibility: "hidden" });

  useLayoutEffect(() => {
    const update = () => {
      const row = anchorRef.current?.parentElement;
      const tooltip = tooltipRef.current;
      if (!row || !tooltip) return;
      const card = row.closest(".win-card");
      const hand = card?.querySelector(".win-hand")?.getBoundingClientRect();
      const bounds = row.getBoundingClientRect();
      const cardBounds = card?.getBoundingClientRect() ?? bounds;
      const margin = 8;
      const gap = 12;
      const width = tooltip.getBoundingClientRect().width;
      const height = tooltip.scrollHeight + 4;
      const viewportHeight = window.innerHeight;
      const viewportWidth = window.innerWidth;
      const left = Math.max(margin, Math.min(bounds.left, viewportWidth - width - margin));
      const below = Math.max(bounds.bottom, hand?.bottom ?? 0) + gap;
      const above = bounds.top - gap - height;
      let next: CSSProperties;
      // Side placements clear the entire card; vertical placements clear both the row and hand.
      if (cardBounds.right + gap + width <= viewportWidth - margin) {
        next = { left: cardBounds.right + gap, top: Math.max(margin, Math.min(bounds.top, viewportHeight - height - margin)), maxHeight: viewportHeight - margin * 2 };
      } else if (cardBounds.left - gap - width >= margin) {
        next = { left: cardBounds.left - gap - width, top: Math.max(margin, Math.min(bounds.top, viewportHeight - height - margin)), maxHeight: viewportHeight - margin * 2 };
      } else if (below + height <= viewportHeight - margin) {
        next = { left, top: below, maxHeight: viewportHeight - below - margin };
      } else if (above >= Math.max(margin, (hand?.bottom ?? 0) + gap)) {
        next = { left, top: above, maxHeight: height };
      } else {
        const upperSpace = bounds.top - gap - Math.max(margin, (hand?.bottom ?? 0) + gap);
        const lowerSpace = viewportHeight - below - margin;
        next = upperSpace > lowerSpace
          ? { left, top: Math.max(margin, (hand?.bottom ?? 0) + gap), maxHeight: Math.max(0, upperSpace) }
          : { left, top: below, maxHeight: Math.max(0, lowerSpace) };
      }
      setPosition(next);
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [info.description]);

  return <>
    <span ref={anchorRef} hidden />
    {createPortal(
      <div ref={tooltipRef} role="tooltip" className={`pattern-tooltip pattern-tooltip--winning ${className}`} style={position}>
        <PatternContent {...info} />
      </div>,
      document.body,
    )}
  </>;
}

/* Use in-flow details on mobile so examples cannot extend off the sheet's edge. */
export function InlinePatternDetail({
  tiles,
  fillerTiles = [],
  description,
}: PatternInfo) {
  return (
    <li className="rules-row-detail">
      <PatternContent tiles={tiles} fillerTiles={fillerTiles} description={description} />
    </li>
  );
}

/* Open hand hints upward because the hand sits at the bottom of the viewport. */
export function WaitsTooltip({ waits, showFan = true }: { waits: WaitInfo[]; showFan?: boolean }) {
  const sorted = [...waits].sort((a, b) => a.tile - b.tile);
  return (
    <div className="pattern-tooltip pattern-tooltip--above-center">
      <p className="pattern-tooltip-desc waits-tooltip-title">Waiting on</p>
      <div className="waits-tooltip-rows">
        {sorted.map((wait) => (
          <div className="waits-tooltip-row" key={wait.tile}>
            <Tile face={tileFace(wait.tile)} w={22} h={30} />
            <span className="waits-tooltip-remaining">×{wait.remaining} left</span>
            {wait.wenzhou && <span className="waits-tooltip-fan waits-tooltip-fan--mcr">Discard {wait.wenzhou.discardTier.name}<br />Self-draw {wait.wenzhou.selfDrawTier.name}</span>}
            {wait.classical && <span className="waits-tooltip-fan waits-tooltip-fan--mcr">Discard {wait.classical.discardTotal}<br />Self-draw {wait.classical.selfDrawTotal}</span>}
            {wait.mcr && <span className="waits-tooltip-fan waits-tooltip-fan--mcr">Discard {wait.mcr.discardPoints}{wait.mcr.discardEligible ? " points" : " (needs 8)"}<br />Self-draw {wait.mcr.selfDrawPoints}{wait.mcr.selfDrawEligible ? " points" : " (needs 8)"}</span>}
            {showFan && !wait.mcr && <span className="waits-tooltip-fan">
              {wait.fan === null ? "—" : wait.fan === "limit" ? "LIMIT" : `${wait.fan} fan`}
            </span>}
          </div>
        ))}
      </div>
    </div>
  );
}

/* The declared tiles behind the locked-in fan or points badge. */
export function LockedFanTooltip({ title, rows }: { title: string; rows: { name: string; value: number | string; tiles: TileId[] }[] }) {
  return (
    <div className="pattern-tooltip pattern-tooltip--below">
      <p className="pattern-tooltip-desc waits-tooltip-title">{title}</p>
      <div className="waits-tooltip-rows">
        {rows.map((entry, i) => (
          <div className="waits-tooltip-row" key={i}>
            <div className="pattern-tooltip-tiles" style={{ marginBottom: 0 }}>
              {entry.tiles.map((tile, j) => (
                <Tile face={tileFace(tile)} w={18} h={26} key={j} />
              ))}
            </div>
            <span className="waits-tooltip-fan">
              {entry.name} +{entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* The best-scoring wait: the completed hand and its fan, or its MCR self-draw points. `discard`
 * is the tile to shed first, or null when the hand already waits. */
export function MaxFanTooltip({
  discard,
  wait,
  handTiles,
}: {
  discard: TileId | null;
  wait: WaitInfo;
  handTiles: TileId[];
}) {
  // Dim one physical copy, not every copy of the tile.
  const discardIndex = discard === null ? -1 : handTiles.indexOf(discard);
  const { mcr, classical } = wait;
  const value = mcr
    ? `${mcr.selfDrawPoints} points by self-draw${mcr.selfDrawEligible ? "" : " (needs 8)"}, ${mcr.discardPoints} on a discard`
    : classical ? `${classical.selfDrawTotal} points by self-draw, ${classical.discardTotal} on a discard`
    : wait.fan === "limit" ? "Limit hand" : `${wait.fan} fan`;
  // MCR flower points sit outside the qualifying total shown in the title.
  const rows = mcr
    ? mcr.selfDrawEntries.filter((entry) => entry.id !== "flower-tiles").map((entry) => ({ name: entry.name, value: entry.points }))
    : classical ? classical.entries.map((entry) => ({ name: entry.name, value: classicalEntryValue(entry) }))
    : wait.entries.map((entry) => ({ name: entry.name, value: entry.fan }));
  return (
    <div className="pattern-tooltip pattern-tooltip--above-center">
      <p className="pattern-tooltip-desc waits-tooltip-title">
        {value}
        {discard === null ? " if you complete this" : " if you discard this and complete it"}
      </p>
      <div className="pattern-tooltip-tiles">
        {handTiles.map((tile, i) => (
          <Tile
            face={tileFace(tile)}
            w={20}
            h={28}
            key={i}
            style={i === discardIndex ? PATTERN_FILLER_STYLE : undefined}
          />
        ))}
        <Tile face={tileFace(wait.tile)} w={20} h={28} />
      </div>
      <div className="waits-tooltip-rows">
        {rows.map((row, i) => (
          <div className="waits-tooltip-row" key={i}>
            <span>{row.name}</span>
            <span className="waits-tooltip-fan">{String(row.value)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
