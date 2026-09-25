import { useEffect, useRef, useState, type RefObject } from "react";
/* Shrink the corner below its fixed top offset; never enlarge it. */
export function useCornerFit(
  ref: RefObject<HTMLDivElement | null>,
  mounted: boolean,
  topOffset: number,
  bottomMargin: number,
): void {
  useEffect(() => {
    if (!mounted) return;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const available = Math.max(1, window.innerHeight - topOffset - bottomMargin);
      const natural = el.offsetHeight;
      const scale = natural > 0 ? Math.min(1, available / natural) : 1;
      el.style.setProperty("--corner-fit-scale", String(scale));
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(document.documentElement);
    if (ref.current) resizeObserver.observe(ref.current);
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      resizeObserver.disconnect();
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, [ref, mounted, topOffset, bottomMargin]);
}

/* Shrink the result card on both axes because the page itself cannot scroll. */
export function useFitScale(ref: RefObject<HTMLDivElement | null>, mounted: boolean, margin: number): void {
  useEffect(() => {
    if (!mounted) return;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const availableWidth = Math.max(1, window.innerWidth - margin * 2);
      const availableHeight = Math.max(1, window.innerHeight - margin * 2);
      const scale = Math.min(1, availableWidth / el.offsetWidth, availableHeight / el.offsetHeight);
      el.style.setProperty("--fit-scale", String(scale));
    };
    update();
    const resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(document.documentElement);
    if (ref.current) resizeObserver.observe(ref.current);
    window.visualViewport?.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      resizeObserver.disconnect();
      window.visualViewport?.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, [ref, mounted, margin]);
}

/* Use device height for landscape phones so hiding browser chrome cannot switch layouts. The
 * coarse-pointer condition excludes short desktop windows. */
const MOBILE_BREAKPOINT_QUERY = "(max-width: 840px), (max-device-height: 500px) and (pointer: coarse)";

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches,
  );
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_BREAKPOINT_QUERY);
    const update = () => setIsMobile(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  return isMobile;
}

export function usePortraitLayout(): boolean {
  const [isPortrait, setIsPortrait] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(orientation: portrait)").matches,
  );
  useEffect(() => {
    const mql = window.matchMedia("(orientation: portrait)");
    const update = () => setIsPortrait(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);
  return isPortrait;
}

function isInstalledDisplayMode(): boolean {
  return window.matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches;
}

/* Fullscreen requests must run directly from a user gesture. Gate the control on API availability
 * and permissions. */
export function useFullscreen(): { isFullscreen: boolean; isInstalled: boolean; isSupported: boolean; toggleFullscreen: () => void } {
  const isSupported =
    typeof document !== "undefined" &&
    typeof document.documentElement.requestFullscreen === "function" &&
    document.fullscreenEnabled !== false;
  const [isInstalled] = useState(isInstalledDisplayMode);
  const [isFullscreen, setIsFullscreen] = useState(
    () => isSupported && document.fullscreenElement != null,
  );
  // Resync on visibility changes because some browsers exit fullscreen without firing
  // fullscreenchange.
  useEffect(() => {
    const resync = () => setIsFullscreen(isSupported && document.fullscreenElement != null);
    if (isSupported) {
      document.addEventListener("fullscreenchange", resync);
      document.addEventListener("visibilitychange", resync);
    }
    return () => {
      if (isSupported) {
        document.removeEventListener("fullscreenchange", resync);
        document.removeEventListener("visibilitychange", resync);
      }
    };
  }, [isSupported]);
  // Prevent overlapping requests while the browser's fullscreen state is still changing.
  const togglePending = useRef(false);
  const autoAttempted = useRef(false);
  useEffect(() => {
    if (!isInstalled || !isSupported) return;
    const enterOnFirstTap = (event: MouseEvent) => {
      if (!event.isTrusted || autoAttempted.current) return;
      autoAttempted.current = true;
      // The explicit control handles its own request; exiting must not trigger re-entry.
      if (document.fullscreenElement || togglePending.current ||
          (event.target instanceof Element && event.target.closest("[data-fullscreen-toggle]"))) return;
      togglePending.current = true;
      const settle = () => {
        togglePending.current = false;
        setIsFullscreen(document.fullscreenElement != null);
      };
      try {
        document.documentElement.requestFullscreen({ navigationUI: "hide" }).then(settle, settle);
      } catch {
        settle();
      }
    };
    document.addEventListener("click", enterOnFirstTap, true);
    return () => document.removeEventListener("click", enterOnFirstTap, true);
  }, [isInstalled, isSupported]);
  const toggleFullscreen = () => {
    if (!isSupported || togglePending.current) return;
    togglePending.current = true;
    const settle = () => {
      togglePending.current = false;
      setIsFullscreen(document.fullscreenElement != null);
    };
    // Read live DOM state in case the displayed state has fallen behind.
    try {
      // Release the pending guard on synchronous throws as well as promise rejection.
      const action = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen({ navigationUI: "hide" });
      action.then(settle, settle);
    } catch {
      settle();
    }
  };
  // Freeze safe-area insets at mount so toggling fullscreen cannot shift the fixed controls.
  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:fixed;top:0;left:0;width:0;height:0;visibility:hidden;" +
      "padding-top:env(safe-area-inset-top);padding-right:env(safe-area-inset-right);" +
      "padding-left:env(safe-area-inset-left);padding-bottom:env(safe-area-inset-bottom);";
    document.body.appendChild(probe);
    const cs = getComputedStyle(probe);
    const root = document.documentElement.style;
    root.setProperty("--safe-top", cs.paddingTop || "0px");
    root.setProperty("--safe-right", cs.paddingRight || "0px");
    root.setProperty("--safe-left", cs.paddingLeft || "0px");
    root.setProperty("--safe-bottom", cs.paddingBottom || "0px");
    document.body.removeChild(probe);
  }, []);
  return { isFullscreen, isInstalled, isSupported, toggleFullscreen };
}

/* Orientation locking is manual and best-effort; the caller gates it on fullscreen. */
export function useOrientationLock(): { isSupported: boolean; toggleOrientation: () => void } {
  const isSupported =
    typeof screen !== "undefined" &&
    typeof screen.orientation !== "undefined" &&
    typeof screen.orientation.lock === "function";
  const toggleOrientation = () => {
    if (!isSupported) return;
    const isLandscape = screen.orientation.type.startsWith("landscape");
    screen.orientation.lock(isLandscape ? "portrait" : "landscape").catch(() => {});
  };
  return { isSupported, toggleOrientation };
}
