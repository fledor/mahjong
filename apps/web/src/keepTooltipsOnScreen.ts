const MARGIN = 8;
const GAP = 6;

/* Areas no tooltip may cover: the player's hand, the claim choices, the winning hand and the side
 * panels of the desktop board. */
const KEEP_CLEAR = ".hand-row, .ml-hand-row, .action-overlay-card, .ml-claim-card, .win-card .win-hand, .corner";

/* The offset each tooltip was last shifted by, in its own (possibly scaled) coordinates. */
const shifts = new WeakMap<HTMLElement, { x: number; y: number }>();

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const overlaps = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/* An area counts only where it can be seen: on screen and not under an overlay such as the score
 * card. Several points are sampled because panels have gaps between their boxes. Tooltips ignore
 * the pointer, so they never hide what they are kept away from. */
function isVisible(el: Element): boolean {
  const r = el.getBoundingClientRect();
  const left = Math.max(r.left, 0);
  const right = Math.min(r.right, window.innerWidth);
  const top = Math.max(r.top, 0);
  const bottom = Math.min(r.bottom, window.innerHeight);
  if (right <= left || bottom <= top) return false;
  for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
    const hit = document.elementFromPoint(left + (right - left) * fx, top + (bottom - top) * fy);
    if (hit !== null && (hit === el || el.contains(hit))) return true;
  }
  return false;
}

/* The shift that keeps a span from `start` of `size` inside a viewport dimension of `limit`. */
function clampShift(start: number, size: number, limit: number): number {
  if (start + size > limit - MARGIN) return limit - MARGIN - (start + size);
  if (start < MARGIN) return MARGIN - start;
  return 0;
}

/* The smallest shift from the natural position that keeps the tooltip on screen and off the areas
 * to keep clear. Candidates sit beside each area; with none clear, the fewest areas are covered. */
function bestShift(natural: Box, width: number, height: number, clear: Box[]): { dx: number; dy: number } {
  const onScreen = (dx: number, dy: number) => ({
    dx: dx + clampShift(natural.left + dx, width, window.innerWidth),
    dy: dy + clampShift(natural.top + dy, height, window.innerHeight),
  });
  const candidates = [onScreen(0, 0)];
  for (const area of clear) {
    // Each area extends every earlier candidate, so iterate over a snapshot while adding.
    const bases = candidates.slice();
    for (const base of bases) {
      candidates.push(onScreen(base.dx, area.top - GAP - height - natural.top));
      candidates.push(onScreen(base.dx, area.bottom + GAP - natural.top));
      candidates.push(onScreen(area.left - GAP - width - natural.left, base.dy));
      candidates.push(onScreen(area.right + GAP - natural.left, base.dy));
    }
  }
  let best = candidates[0]!;
  let bestCost = Infinity;
  for (const shift of candidates) {
    const box = { left: natural.left + shift.dx, top: natural.top + shift.dy, right: natural.left + shift.dx + width, bottom: natural.top + shift.dy + height };
    const covered = clear.filter((area) => overlaps(box, area)).length;
    const cost = covered * 1e6 + Math.abs(shift.dx) + Math.abs(shift.dy);
    if (cost < bestCost) {
      best = shift;
      bestCost = cost;
    }
  }
  return best;
}

function fit(el: HTMLElement, clear: Box[]): void {
  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || el.offsetWidth === 0) return;
  // Tooltips inside the board inherit its scale; translate works in unscaled pixels.
  const scale = rect.width / el.offsetWidth;
  const previous = shifts.get(el) ?? { x: 0, y: 0 };
  const left = rect.left - previous.x * scale;
  const top = rect.top - previous.y * scale;
  const natural = { left, top, right: left + rect.width, bottom: top + rect.height };
  const { dx, dy } = bestShift(natural, rect.width, rect.height, clear);
  const next = { x: dx / scale, y: dy / scale };
  if (Math.abs(next.x - previous.x) < 0.5 && Math.abs(next.y - previous.y) < 0.5) return;
  shifts.set(el, next);
  el.style.translate = next.x || next.y ? `${next.x}px ${next.y}px` : "";
}

/* Every open tooltip is shifted back inside the viewport and off the areas to keep clear, whatever
 * positioned it. Tooltips move with hover, scrolling and layout changes, so open ones are checked
 * each frame; the loop runs only while one exists. */
export function keepTooltipsOnScreen(): () => void {
  let frame = 0;
  const tick = () => {
    const tooltips = document.querySelectorAll<HTMLElement>(".pattern-tooltip");
    if (tooltips.length > 0) {
      const clear = [...document.querySelectorAll(KEEP_CLEAR)].filter(isVisible).map((el) => el.getBoundingClientRect());
      tooltips.forEach((el) => fit(el, clear));
    }
    frame = tooltips.length > 0 ? requestAnimationFrame(tick) : 0;
  };
  const observer = new MutationObserver(() => {
    if (!frame) frame = requestAnimationFrame(tick);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
  };
}
