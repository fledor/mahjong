import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import { forLayout, handTileSelector, type TutorialLayout, type TutorialStep } from "./tutorial";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 14;
const RING_PAD = 4;
// Distance beyond the target over which the grey-out ramps to full strength.
const FALLOFF = 500;
const SEQUENCE_MS = 750;

function measureAll(selector: string): Rect[] {
  const rects: Rect[] = [];
  for (const el of document.querySelectorAll(selector)) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) rects.push({ x: r.left, y: r.top, w: r.width, h: r.height });
  }
  return rects;
}

function union(rects: Rect[]): Rect[] {
  if (rects.length === 0) return [];
  const left = Math.min(...rects.map((r) => r.x));
  const top = Math.min(...rects.map((r) => r.y));
  const right = Math.max(...rects.map((r) => r.x + r.w));
  const bottom = Math.max(...rects.map((r) => r.y + r.h));
  return [{ x: left, y: top, w: right - left, h: bottom - top }];
}

const settled = (a: Rect[], b: Rect[]) =>
  a.length === b.length &&
  a.every((r, i) => Math.abs(r.x - b[i]!.x) < 0.5 && Math.abs(r.y - b[i]!.y) < 0.5 && Math.abs(r.w - b[i]!.w) < 0.5 && Math.abs(r.h - b[i]!.h) < 0.5);

/* Tracks targets every frame because tiles reflow, claim popups appear, and the board rescales
 * without any event the tutorial could subscribe to. */
function useTrackedRects(selector: string | null, merge: boolean): Rect[] {
  const [rects, setRects] = useState<Rect[]>([]);
  useEffect(() => {
    if (!selector) return;
    let frame = 0;
    const loop = () => {
      const measured = measureAll(selector);
      const next = merge ? union(measured) : measured;
      setRects((shown) => (settled(shown, next) ? shown : next));
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [selector, merge]);
  return selector ? rects : [];
}

function useSequenceIndex(step: TutorialStep, length: number): number {
  const [state, setState] = useState({ step, index: 0 });
  const index = state.step === step ? state.index : 0;
  useEffect(() => {
    if (index >= length) return;
    const timer = setTimeout(() => setState({ step, index: index + 1 }), SEQUENCE_MS);
    return () => clearTimeout(timer);
  }, [step, index, length]);
  return index;
}

export type TutorialPlacement = "center" | "top" | "bottom" | "left" | "right";

// Clearance kept between the card and whatever the step explains.
const AVOID_PAD = 8;

function overlapArea(a: DOMRect, b: Rect): number {
  const w = Math.min(a.right, b.x + b.w + AVOID_PAD) - Math.max(a.left, b.x - AVOID_PAD);
  const h = Math.min(a.bottom, b.y + b.h + AVOID_PAD) - Math.max(a.top, b.y - AVOID_PAD);
  return w > 0 && h > 0 ? w * h : 0;
}

interface PlacementSearch {
  step: TutorialStep | null;
  order: string;
  index: number;
  areas: number[];
  done: boolean;
  /* Settled on the least-overlapping position because every position overlaps. */
  fallback: boolean;
}

/* Tries each placement in order and keeps the first that leaves the explained elements visible.
 * Runs in a layout effect, so the search finishes before the browser paints. */
function usePlacement(step: TutorialStep, placements: TutorialPlacement[], avoid: string | null) {
  // Re-renders as the explained elements move, so the search below re-checks against them.
  const [avoidRect] = useTrackedRects(avoid, true);
  const cardRef = useRef<HTMLElement>(null);
  const order = placements.join();
  const [state, setState] = useState<PlacementSearch>({ step: null, order: "", index: 0, areas: [], done: false, fallback: false });
  const index = state.step === step && state.order === order ? state.index : 0;
  // Placement depends on the rendered card size, which is only known after layout.
  /* eslint-disable react/set-state-in-effect */
  useLayoutEffect(() => {
    const el = cardRef.current;
    if (!el) return;
    const search = state.step === step && state.order === order ? state : { step, order, index: 0, areas: [], done: false, fallback: false };
    const card = el.getBoundingClientRect();
    const overlap = avoid ? measureAll(avoid).reduce((sum, r) => sum + overlapArea(card, r), 0) : 0;
    if (search.done) {
      // A target that appears or moves later, such as a claim popup, restarts the search.
      if (overlap > 0 && !search.fallback) setState({ ...search, index: 0, areas: [], done: false });
      return;
    }
    if (overlap === 0) {
      setState({ ...search, done: true, fallback: false });
      return;
    }
    const areas = [...search.areas];
    areas[search.index] = overlap;
    if (search.index < placements.length - 1) {
      setState({ ...search, areas, index: search.index + 1 });
    } else {
      const best = areas.indexOf(Math.min(...areas));
      setState({ ...search, areas, index: best, done: true, fallback: true });
    }
  }, [state, step, order, avoid, avoidRect, placements.length]);
  /* eslint-enable react/set-state-in-effect */
  return { cardRef, placement: placements[index] ?? placements[0]! };
}

/* Scrolls the explained elements into view, for the score card on short landscape screens. Waits a
 * few frames because the elements can mount just after the step changes. */
function useScrollIntoView(selector: string | null) {
  useEffect(() => {
    if (!selector) return;
    let frame = 0;
    let tries = 0;
    const attempt = () => {
      const els = [...document.querySelectorAll(selector)];
      if (els.length === 0) {
        if (++tries < 30) frame = requestAnimationFrame(attempt);
        return;
      }
      els.at(-1)!.scrollIntoView({ block: "nearest" });
      els[0]!.scrollIntoView({ block: "nearest" });
    };
    frame = requestAnimationFrame(attempt);
    return () => cancelAnimationFrame(frame);
  }, [selector]);
}

function spotlightMask(rect: Rect): string {
  // An ellipse through the padded rectangle's corners, widened by the falloff distance.
  const hw = (rect.w / 2 + PAD) * Math.SQRT2;
  const hh = (rect.h / 2 + PAD) * Math.SQRT2;
  const rx = hw + FALLOFF;
  const ry = hh + FALLOFF;
  const clear = Math.max(hw / rx, hh / ry) * 100;
  return `radial-gradient(ellipse ${rx}px ${ry}px at ${rect.x + rect.w / 2}px ${rect.y + rect.h / 2}px, transparent ${clear}%, #000 100%)`;
}

export function TutorialCoach({
  step,
  stepIndex,
  stepCount,
  waiting,
  layout,
  placements,
  onNext,
}: {
  step: TutorialStep;
  stepIndex: number;
  stepCount: number;
  waiting: boolean;
  layout: TutorialLayout;
  /* Preferred card positions, best first. */
  placements: TutorialPlacement[];
  onNext: () => void;
}) {
  const sequence = step.sequence ? forLayout(step.sequence, layout) : [];
  const sequenceIndex = useSequenceIndex(step, sequence.length);
  const inSequence = sequenceIndex < sequence.length;
  const ring = waiting || !step.ring ? null : forLayout(step.ring, layout);
  const sequenceSpot = inSequence ? sequence[sequenceIndex] : sequence.at(-1);
  const tiles = step.highlight?.map((tile) => handTileSelector(tile, layout)).join(", ");
  const target = step.target ? forLayout(step.target, layout) : undefined;
  const spot = waiting ? null : (target ?? sequenceSpot ?? ring ?? tiles ?? null);
  const [spotRect] = useTrackedRects(spot, true);
  const avoid = waiting ? null : (target ?? (sequence.length ? sequence.join(", ") : null) ?? ring ?? tiles ?? null);
  const { cardRef, placement } = usePlacement(step, placements, avoid);
  useScrollIntoView(waiting ? null : (target ?? ring));
  const ringRects = useTrackedRects(ring, false);
  const mask = spotRect ? spotlightMask(spotRect) : undefined;
  const shadeStyle: CSSProperties = mask
    ? { maskImage: mask, WebkitMaskImage: mask, opacity: 1 }
    : { opacity: waiting ? 0 : 0.5 };
  return (
    <>
      <div className="tutorial-shade" style={shadeStyle} />
      {ringRects.map((r, i) => (
        <div
          key={i}
          className="tutorial-ring"
          style={{ left: r.x - RING_PAD, top: r.y - RING_PAD, width: r.w + RING_PAD * 2, height: r.h + RING_PAD * 2 }}
        >
          <span className="tutorial-ring-glow" />
        </div>
      ))}
      <aside ref={cardRef} className={`tutorial-card tutorial-card--${layout} tutorial-card--${placement}`} aria-live="polite">
        <span className="tutorial-card-count">
          Tutorial · {stepIndex + 1}/{stepCount}
        </span>
        <p className={waiting ? "tutorial-card-waiting" : undefined}>
          {waiting ? "The other players are taking their turns…" : forLayout(step.text, layout)}
        </p>
        {!waiting && step.example && (
          <div className="tutorial-example">
            {step.example.map((group, i) => (
              <div className="tutorial-example-group" key={i}>
                <div className="tutorial-example-tiles">
                  {group.tiles.map((tile, j) => (
                    <Tile face={tileFace(tile)} w={30} h={42} key={j} />
                  ))}
                </div>
                <span className="tutorial-example-label">{group.label}</span>
              </div>
            ))}
          </div>
        )}
        {!step.expect && !step.finish && (
          <button type="button" className="btn-pixel btn-pixel--sm" onClick={onNext}>
            Next
          </button>
        )}
      </aside>
    </>
  );
}
