import { useEffect, useState, type CSSProperties } from "react";
import { Tile } from "./Tile";
import { tileFace } from "./tileArt";
import type { TutorialStep } from "./tutorial";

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

function useSequenceIndex(step: TutorialStep): number {
  const [state, setState] = useState({ step, index: 0 });
  const index = state.step === step ? state.index : 0;
  const length = step.sequence?.length ?? 0;
  useEffect(() => {
    if (index >= length) return;
    const timer = setTimeout(() => setState({ step, index: index + 1 }), SEQUENCE_MS);
    return () => clearTimeout(timer);
  }, [step, index, length]);
  return index;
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
  placement,
  onNext,
}: {
  step: TutorialStep;
  stepIndex: number;
  stepCount: number;
  waiting: boolean;
  placement: "center" | "top" | "bottom";
  onNext: () => void;
}) {
  const sequenceIndex = useSequenceIndex(step);
  const sequence = step.sequence ?? [];
  const inSequence = sequenceIndex < sequence.length;
  const ring = waiting ? null : (step.ring ?? null);
  const sequenceSpot = inSequence ? sequence[sequenceIndex] : sequence.at(-1);
  const tiles = step.highlight?.map((tile) => `.hand-row [data-tile-id="${tile}"]`).join(", ");
  const spot = waiting ? null : (step.target ?? sequenceSpot ?? ring ?? tiles ?? null);
  const [spotRect] = useTrackedRects(spot, true);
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
        />
      ))}
      <aside className={`tutorial-card tutorial-card--${placement}`} aria-live="polite">
        <span className="tutorial-card-count">
          Tutorial · {stepIndex + 1}/{stepCount}
        </span>
        <p className={waiting ? "tutorial-card-waiting" : undefined}>
          {waiting ? "The other players are taking their turns…" : step.text}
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
