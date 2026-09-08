import { useEffect, useState, type RefObject } from "react";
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

export const MOBILE_CORNER_RESERVE_WIDTH = 130 + 36;

export const MOBILE_LANDSCAPE_RIGHT_RESERVE_WIDTH = 68;

export const MOBILE_LANDSCAPE_LEFT_GAP = 24;

export const MOBILE_LANDSCAPE_HAND_RIGHT_RESERVE_WIDTH = 24;

const MOBILE_LANDSCAPE_OPP_MAX_RATIO = 1.6;

export const MOBILE_LANDSCAPE_HAND_GAP = 45;

export const MOBILE_PORTRAIT_HAND_GAP = 100;

/* Keep mobile hand tiles readable when the board must shrink to fit. */
export const MOBILE_HAND_MIN_SCALE = 0.8;

export const MOBILE_LANDSCAPE_HAND_MIN_SCALE = 1.3;

/* Cap extra portrait spacing on tall displays. */
const PORTRAIT_GAP_BOOST_MAX = 140;

/* Keep opponent labels and claim controls readable independently of board scale. */
const MOBILE_LEGIBILITY_MIN_SCALE = 0.85;

/* Cap the nested boost so labels cannot outgrow their surrounding cells. */
const MOBILE_LEGIBILITY_MAX_RATIO = 1.8;

const MOBILE_HAND_ROW_CANDIDATES = [2, 3, 4, 5];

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
  landscapeRightReserve: number | null,
  oppListRef: RefObject<HTMLDivElement | null> | null,
  handGap: number,
  maxHand: number,
  handTileW: number,
  handTileH: number,
  handTileGap: number,
  handPadX: number,
  handPadY: number,
  drawnGap: number,
): { handRowTiles: number | null } {
  const [handRowTiles, setHandRowTiles] = useState<number | null>(null);
  const [prevMaxHand, setPrevMaxHand] = useState(maxHand);
  if (maxHand !== prevMaxHand) {
    setPrevMaxHand(maxHand);
    setHandRowTiles(null);
  }
  useEffect(() => {
    const update = () => {
      const el = scaleRef.current;
      if (!el) return;
      // Read the header directly to avoid using geometry from the previous render.
      const topBarHeight = topBarRef?.current?.getBoundingClientRect().height ?? 0;
      const availableHeight = Math.max(1, window.innerHeight - shellPadding.height - chromeReserve.height - topBarHeight);
      const availableWidth = Math.max(1, window.innerWidth - shellPadding.width - chromeReserve.width);
      const widthEl = boardWidthRef?.current ?? el;
      if (boardWidthRef && landscapeRightReserve === null) {
        const handTop = widthEl.offsetTop + widthEl.offsetHeight + handGap;
        let bestTiles = Math.ceil(maxHand / MOBILE_HAND_ROW_CANDIDATES[0]!);
        let bestTileSize = -Infinity;
        let bestFillingTiles: number | null = null;
        let bestFillingTileSize = -Infinity;
        for (const rows of MOBILE_HAND_ROW_CANDIDATES) {
          const tiles = Math.ceil(maxHand / rows);
          const rowNaturalWidth = handTileW * tiles + handTileGap * (tiles - 1) + handPadX * 2 + drawnGap + 4;
          const handNaturalHeight = handTileH * rows + handTileGap * (rows - 1) + handPadY * 2 + 4;
          let candidateScale = Math.min(
            availableHeight / el.offsetHeight,
            availableWidth / widthEl.offsetWidth,
            availableHeight / (handTop + handNaturalHeight),
          );
          candidateScale = Math.max(candidateScale, MIN_BOARD_SCALE);
          candidateScale = Math.min(candidateScale, MAX_BOARD_SCALE);
          const targetWidthScale = availableWidth / rowNaturalWidth;
          let candidateHandScale = targetWidthScale;
          const candidateSpareHeight = Math.max(0, availableHeight - (handTop + handNaturalHeight) * candidateScale);
          candidateHandScale = Math.min(candidateHandScale, candidateScale + candidateSpareHeight / handNaturalHeight);
          const tileSize = handTileW * candidateHandScale;
          if (tileSize > bestTileSize) {
            bestTileSize = tileSize;
            bestTiles = tiles;
          }
          if (candidateHandScale >= targetWidthScale * 0.999 && tileSize > bestFillingTileSize) {
            bestFillingTileSize = tileSize;
            bestFillingTiles = tiles;
          }
        }
        const chosenTiles = bestFillingTiles ?? bestTiles;
        setHandRowTiles((prev) => (prev === chosenTiles ? prev : chosenTiles));
      }
      // Include the separately positioned hand in the full-stack height budget.
      const handFooterNaturalHeight = handFooterRef?.current?.offsetHeight ?? 0;
      // Use Infinity for an inactive constraint; dividing by Infinity would force the scale to zero.
      const fullStackHeightTerm = boardWidthRef
        ? availableHeight / (widthEl.offsetTop + widthEl.offsetHeight + handGap + handFooterNaturalHeight)
        : Infinity;
      const widthFit = availableWidth / widthEl.offsetWidth;
      let scale: number;
      if (handMinScale === null) {
        scale = availableHeight / el.offsetHeight;
        if (scale > 1) scale = Math.min(scale, Math.max(widthFit, 1));
      } else {
        scale = Math.min(availableHeight / el.offsetHeight, widthFit, fullStackHeightTerm);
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
      const handFooterElForWidth = handFooterRef?.current;
      if (handEl && handEl.offsetWidth > 0) {
        if (landscapeRightReserve !== null && handFooterElForWidth) {
          const handStartLeft = handFooterElForWidth.getBoundingClientRect().left;
          const viewportWidthPx = window.innerWidth;
          const maxHandRowWidth = Math.max(1, viewportWidthPx - landscapeRightReserve - handStartLeft);
          effectiveHandScale = Math.min(effectiveHandScale, maxHandRowWidth / handEl.offsetWidth);
        } else {
          effectiveHandScale = availableWidth / handEl.offsetWidth;
        }
      }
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
      let oppScaleRatio = 1;
      const oppListEl = oppListRef?.current;
      const handFooterElForOpp = handFooterRef?.current;
      if (oppListEl && oppListEl.offsetWidth > 0 && oppListEl.offsetHeight > 0 && boardWidthRef) {
        const oppListRect = oppListEl.getBoundingClientRect();
        const viewportWidthPx = window.visualViewport?.width ?? window.innerWidth;
        const maxOppListWidth = Math.max(1, viewportWidthPx - MOBILE_LANDSCAPE_RIGHT_RESERVE_WIDTH - oppListRect.left);
        const widthAbsScale = maxOppListWidth / oppListEl.offsetWidth;
        const maxOppListHeight = handFooterElForOpp
          ? Math.max(1, handFooterElForOpp.getBoundingClientRect().top - oppListRect.top - 10)
          : Infinity;
        const heightAbsScale = maxOppListHeight / oppListEl.offsetHeight;
        const effectiveOppScale = Math.max(
          scale,
          Math.min(widthAbsScale, heightAbsScale, scale * MOBILE_LANDSCAPE_OPP_MAX_RATIO),
        );
        oppScaleRatio = effectiveOppScale / scale;
      }
      document.documentElement.style.setProperty("--opp-scale-ratio", String(oppScaleRatio));
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(document.documentElement);
    if (scaleRef.current) resizeObserver.observe(scaleRef.current);
    // The board can resize independently of the absolutely positioned hand.
    if (boardWidthRef?.current) resizeObserver.observe(boardWidthRef.current);
    // The portrait header can change height when room information appears.
    if (topBarRef?.current) resizeObserver.observe(topBarRef.current);
    if (boardWidthRef) {
      if (handRowRef?.current) resizeObserver.observe(handRowRef.current);
      if (handFooterRef?.current) resizeObserver.observe(handFooterRef.current);
    }
    window.addEventListener("orientationchange", update);
    return () => {
      resizeObserver.disconnect();
      window.removeEventListener("orientationchange", update);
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
    landscapeRightReserve,
    oppListRef,
    handGap,
    maxHand,
    handTileW,
    handTileH,
    handTileGap,
    handPadX,
    handPadY,
    drawnGap,
  ]);
  return { handRowTiles };
}
