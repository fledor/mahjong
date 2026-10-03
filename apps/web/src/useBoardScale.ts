import { useEffect, useRef, type RefObject } from "react";
/* Keep these padding values in sync with .app-shell in App.css. */
export const SHELL_VERTICAL_PADDING = 10 + 16;

export const SHELL_HORIZONTAL_PADDING = 34 + 34;

/* Keep mobile horizontal padding in sync with .app-shell in App.css. */
export const MOBILE_SHELL_HORIZONTAL_PADDING = 10 + 10;

/* Cap enlargement on large displays. */
const MAX_BOARD_SCALE = 1.7;

/* Keep the scale positive even when fixed controls exceed the viewport. */
const MIN_BOARD_SCALE = 0.3;

/* Reserve each desktop corner's width, inset, and gap beside the centered board. */
export const CORNER_RESERVE_WIDTH = 240 + 20 + 20;

/* Leaves room for the floating meld row above the portrait hand. */
export const MOBILE_PORTRAIT_HAND_GAP = 112;

/* Keep mobile hand tiles readable when the board must shrink to fit. */
export const MOBILE_HAND_MIN_SCALE = 0.8;

/* Cap extra portrait spacing on tall displays. */
const PORTRAIT_GAP_BOOST_MAX = 140;

/* Keep opponent labels and claim controls readable independently of board scale. */
const MOBILE_LEGIBILITY_MIN_SCALE = 0.85;

/* Cap the nested boost so labels cannot outgrow their surrounding cells. */
const MOBILE_LEGIBILITY_MAX_RATIO = 1.8;

/* Measure untransformed dimensions to fit the board on both axes. `mounted` must track the
 * rendered subtree, including the menu transition, so measurement runs after refs attach. */
export function useBoardScale(
  scaleRef: RefObject<HTMLDivElement | null>,
  mounted: boolean,
  shellPadding: { width: number; height: number },
  chromeReserve: { width: number; height: number },
  handMinScale: number | null,
  handRowRef: RefObject<HTMLDivElement | null> | null,
  handFooterRef: RefObject<HTMLDivElement | null> | null,
  topBarRef: RefObject<HTMLDivElement | null> | null,
  enableLegibilityBoost: boolean,
  boardWidthRef: RefObject<HTMLDivElement | null> | null,
  /* Gap between the board and the separately positioned hand. Unused without boardWidthRef. */
  handGap: number,
  /* Portrait hand geometry in unscaled layout pixels. */
  maxHand: number,
  handTileW: number,
  handTileH: number,
  handTileGap: number,
  handPadX: number,
  handPadY: number,
  drawnGap: number,
  /* Runs after each fit with the scale applied, for layout that depends on the result. */
  afterFit?: (scale: number) => void,
): { handRowTiles: number | null } {
  const isPortrait = boardWidthRef !== null;
  // A ref keeps a new callback identity from re-running the fit effect every render.
  const afterFitRef = useRef(afterFit);
  useEffect(() => {
    afterFitRef.current = afterFit;
  });
  const handRowTiles = isPortrait ? Math.ceil(maxHand / 3) : null;
  useEffect(() => {
    const update = () => {
      const el = scaleRef.current;
      if (!el) return;
      // Read the header directly to avoid using geometry from the previous render.
      const topBarHeight = topBarRef?.current?.getBoundingClientRect().height ?? 0;
      // The layout viewport ignores pinch zoom, so zooming in doesn't refit the board.
      const availableHeight = Math.max(1, window.innerHeight - shellPadding.height - chromeReserve.height - topBarHeight);
      const availableWidth = Math.max(1, window.innerWidth - shellPadding.width - chromeReserve.width);
      // With boardWidthRef, the hand sits outside the board's flow and gets its own scale budget.
      // Fitting both as one block would let the hand shrink the board and the board clamp the hand.
      const widthEl = boardWidthRef?.current ?? el;
      // Include the separately positioned hand in the full-stack height budget.
      const handFooterNaturalHeight = handFooterRef?.current?.offsetHeight ?? 0;
      // Use Infinity for an inactive constraint; dividing by Infinity would force the scale to zero.
      const fullStackHeightTerm = boardWidthRef
        ? availableHeight / (widthEl.offsetTop + widthEl.offsetHeight + handGap + handFooterNaturalHeight)
        : Infinity;
      const widthFit = availableWidth / widthEl.offsetWidth;
      // Desktop stays height-primary, with width capping growth past 1. Portrait phones are
      // width-bound.
      let scale: number;
      if (handMinScale === null) {
        scale = availableHeight / el.offsetHeight;
        if (scale > 1) scale = Math.min(scale, Math.max(widthFit, 1));
      } else {
        scale = Math.min(availableHeight / el.offsetHeight, widthFit, fullStackHeightTerm);
      }

      if (isPortrait && handRowTiles !== null) {
        // Reserve a full-width three-row hand before fitting the board into the space above it.
        const rowWidth = handTileW * handRowTiles + handTileGap * (handRowTiles - 1) + handPadX * 2 + drawnGap + 4;
        const rowHeight = handTileH * 3 + handTileGap * 2 + handPadY * 2 + 4;
        const handHeight = Math.max(rowHeight, handFooterNaturalHeight) * availableWidth / rowWidth;
        const handTop = widthEl.offsetTop + widthEl.offsetHeight + handGap;
        scale = Math.min(scale, Math.max(0, availableHeight - handHeight) / handTop);
      }

      scale = Math.max(scale, MIN_BOARD_SCALE);
      scale = Math.min(scale, MAX_BOARD_SCALE);
      document.documentElement.style.setProperty("--board-scale", String(scale));
      // Position the separately-flowed hand in the scale container's local coordinates, avoiding
      // measurements affected by the previous transform.
      const handTop = boardWidthRef ? widthEl.offsetTop + widthEl.offsetHeight + handGap : null;
      if (handTop !== null) {
        document.documentElement.style.setProperty("--hand-top", `${handTop}px`);
      }
      // Nested scales multiply, so divide the desired hand scale by the board scale.
      let effectiveHandScale = handMinScale === null ? scale : Math.max(handMinScale, scale);
      const handEl = handRowRef?.current;
      // Portrait fills the available width rather than only capping growth.
      if (handEl && handEl.offsetWidth > 0) effectiveHandScale = availableWidth / handEl.offsetWidth;
      // Cap downward hand growth by the remaining viewport height.
      const spareHeight =
        handTop !== null
          ? Math.max(0, availableHeight - (handTop + handFooterNaturalHeight) * scale)
          : Math.max(0, availableHeight - el.offsetHeight * scale);
      const handFooterEl = handFooterRef?.current;
      if (handFooterEl && handFooterEl.offsetHeight > 0) {
        effectiveHandScale = Math.min(effectiveHandScale, scale + spareHeight / handFooterEl.offsetHeight);
      }
      const handRatio = effectiveHandScale / scale;
      document.documentElement.style.setProperty("--hand-scale-ratio", String(handRatio));
      // Spread spare portrait height across the gaps around the board.
      const handBoostHeight = handFooterEl ? handFooterEl.offsetHeight * Math.max(0, effectiveHandScale - scale) : 0;
      const remainingSpare = Math.max(0, spareHeight - handBoostHeight);
      const gapBoost = topBarRef ? Math.min(remainingSpare, PORTRAIT_GAP_BOOST_MAX) : 0;
      // Give the taller hand row more breathing room than the header.
      document.documentElement.style.setProperty("--portrait-gap-boost-top", `${gapBoost * 0.4}px`);
      document.documentElement.style.setProperty("--portrait-gap-boost-bottom", `${gapBoost * 0.6}px`);
      // Convert the absolute legibility floor into a nested scale ratio.
      const legibilityRatio = enableLegibilityBoost
        ? Math.min(Math.max(MOBILE_LEGIBILITY_MIN_SCALE, scale) / scale, MOBILE_LEGIBILITY_MAX_RATIO)
        : 1;
      document.documentElement.style.setProperty("--mobile-legibility-boost", String(legibilityRatio));
      afterFitRef.current?.(scale);
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    // Wrapping and melds change the content size without a viewport change.
    resizeObserver.observe(document.documentElement);
    if (scaleRef.current) resizeObserver.observe(scaleRef.current);
    // The board can resize independently of the absolutely positioned hand.
    if (boardWidthRef?.current) resizeObserver.observe(boardWidthRef.current);
    // The portrait header can change height when room information appears.
    if (topBarRef?.current) resizeObserver.observe(topBarRef.current);
    // The hand is absolutely positioned, so watch its row-count changes directly.
    if (boardWidthRef) {
      if (handRowRef?.current) resizeObserver.observe(handRowRef.current);
      if (handFooterRef?.current) resizeObserver.observe(handFooterRef.current);
    }
    let resizeFrame = 0;
    const scheduleUpdate = () => {
      cancelAnimationFrame(resizeFrame);
      // WebKit can deliver resize before the new viewport dimensions reach layout.
      resizeFrame = requestAnimationFrame(() => {
        update();
        resizeFrame = requestAnimationFrame(update);
      });
    };
    const visualResize = () => {
      // Browser chrome changes need a settled measurement; pinch zoom must not refit the board.
      if (window.visualViewport?.scale === 1) scheduleUpdate();
    };
    window.addEventListener("resize", scheduleUpdate);
    window.addEventListener("orientationchange", scheduleUpdate);
    window.visualViewport?.addEventListener("resize", visualResize);
    return () => {
      cancelAnimationFrame(resizeFrame);
      resizeObserver.disconnect();
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("orientationchange", scheduleUpdate);
      window.visualViewport?.removeEventListener("resize", visualResize);
    };
  }, [
    scaleRef,
    mounted,
    shellPadding.width,
    shellPadding.height,
    chromeReserve.width,
    chromeReserve.height,
    handMinScale,
    handRowRef,
    handFooterRef,
    topBarRef,
    enableLegibilityBoost,
    boardWidthRef,
    handGap,
    isPortrait,
    handRowTiles,
    handTileW,
    handTileH,
    handTileGap,
    handPadX,
    handPadY,
    drawnGap,
  ]);
  return { handRowTiles };
}
