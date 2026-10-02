import { useContext, useId, type CSSProperties } from "react";
import { TileLabelContext } from "./TileLabelContext";
import { cornerLabel } from "./tileLabel";

/* Vendored art and licenses are listed in public/tiles/NOTICE.md. Flower art retains its original
 * colors; other faces use the tile's sepia tint. */

export type TileSuit = "p" | "b" | "c" | "h";

export interface TileFace {
  suit: TileSuit;
  num?: number;
  ch?: string;
}

const SUIT_SVG: Record<string, string> = { p: "Pin", b: "Sou", c: "Man" };
const HONOR_SVG: Record<string, string> = {
  東: "Ton",
  南: "Nan",
  西: "Shaa",
  北: "Pei",
  中: "Chun",
  發: "Hatsu",
  白: "Haku",
};

const FLOWER_SVG: Record<string, string> = {
  春: "Season1",
  夏: "Season2",
  秋: "Season3",
  冬: "Season4",
  梅: "Flower1",
  蘭: "Flower2",
  菊: "Flower3",
  竹: "Flower4",
};

// Non-component exports live in separate modules to keep Fast Refresh working.

export function Tile({
  face,
  w = 56,
  h = 78,
  faceDown = false,
  dir = "up",
  highlight = false,
  dimmed = false,
  onMouseEnter,
  onMouseLeave,
  style,
}: {
  face: TileFace;
  w?: number;
  h?: number;
  faceDown?: boolean;
  dir?: "up" | "left" | "right";
  highlight?: boolean;
  /* Greys out tiles that don't match the hovered one. */
  dimmed?: boolean;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  style?: CSSProperties;
}) {
  const suit = face.suit;
  const n = face.num ?? 0;
  const ch = face.ch ?? "";
  const r = Math.max(2, Math.round(h * 0.06));
  const showLabel = useContext(TileLabelContext);
  const label = showLabel && !faceDown ? cornerLabel(suit, n, ch) : null;
  const gradId = useId();

  let shadow: string;
  if (dir === "left") shadow = "3px 0 0 #4c2011, 6px 0 0 #341509, 8px 2px 10px rgba(0,0,0,.45)";
  else if (dir === "right")
    shadow = "-3px 0 0 #4c2011, -6px 0 0 #341509, -8px 2px 10px rgba(0,0,0,.45)";
  else if (faceDown) shadow = "0 2px 0 #1f4433, 0 4px 0 #14301f, 0 6px 8px rgba(0,0,0,.5)";
  else if (h > 60) shadow = "0 3px 0 #c8a86f, 0 7px 0 #9a7c4a, 0 12px 18px rgba(0,0,0,.55)";
  else shadow = "0 2px 0 #c8a86f, 0 4px 0 #9a7c4a, 0 6px 8px rgba(0,0,0,.4)";

  const ring = highlight ? ", 0 0 0 3px #e8a33d, 0 0 26px rgba(232,163,61,.75)" : "";
  const faceBg = highlight ? "linear-gradient(#fffaf0, #f4e5c6)" : "linear-gradient(#fdf6e6, #edddbe)";
  const dimStyle: CSSProperties = dimmed ? { filter: "grayscale(.55) brightness(.82)", opacity: 0.72 } : {};
  // Delay dimming so a passing cursor doesn't flash tiles grey; undimming is instant.
  const dimTransition = dimmed
    ? "box-shadow .1s steps(2, end), filter .5s ease .12s, opacity .5s ease .12s"
    : "box-shadow .1s steps(2, end), filter .1s ease, opacity .1s ease";

  const boxStyle: CSSProperties = faceDown
    ? {
        position: "relative",
        width: w,
        height: h,
        borderRadius: r,
        backgroundColor: "#2f6047",
        backgroundImage:
          "radial-gradient(rgba(0,0,0,.18) 1px, transparent 1px), linear-gradient(#4a8a68, #2f6047)",
        backgroundSize: "4px 4px, auto",
        border: "1px solid rgba(190,235,205,.18)",
        boxShadow: shadow,
      }
    : {
        position: "relative",
        width: w,
        height: h,
        borderRadius: r,
        background: faceBg,
        border: "1px solid #cbb387",
        boxShadow: shadow + ring,
        ...dimStyle,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        transition: dimTransition,
      };

  const isFlower = suit === "h" && FLOWER_SVG[ch] != null;
  const svgName = faceDown
    ? null
    : suit === "h"
      ? (isFlower ? FLOWER_SVG[ch] : HONOR_SVG[ch])
      : `${SUIT_SVG[suit]}${n}`;

  return (
    <div
      style={{ ...boxStyle, ...style }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      aria-label={faceDown ? "concealed tile" : suit === "h" ? ch : `${suit} ${n}`}
    >
      {svgName && (
        <img
          src={`/tiles/${svgName}.svg`}
          alt=""
          draggable={false}
          style={{
            width: "88%",
            height: "88%",
            objectFit: "contain",
            mixBlendMode: "multiply",
            filter: isFlower ? undefined : "sepia(.22) saturate(.86) contrast(1.04) brightness(.98)",
            pointerEvents: "none",
          }}
        />
      )}
      {label &&
        (() => {
          const fontSize = Math.max(14, Math.round(h * 0.34));
          const gradStops = highlight ? (["#fffaf0", "#f4e5c6"] as const) : (["#fdf6e6", "#edddbe"] as const);
          return (
            // SVG fill and stroke keep the label outline consistent across browsers.
            // userSpaceOnUse aligns its gradient with the full tile height.
            <svg
              width={w}
              height={h}
              style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
            >
              <defs>
                <linearGradient id={gradId} x1="0" y1="0" x2="0" y2={h} gradientUnits="userSpaceOnUse">
                  <stop offset="0" stopColor={gradStops[0]} />
                  <stop offset="1" stopColor={gradStops[1]} />
                </linearGradient>
              </defs>
              {/* Halo: the glyph outline, stroked in the face gradient. */}
              <text
                x={w - 3}
                y={fontSize * 0.82}
                textAnchor="end"
                fontFamily="'Ma Shan Zheng', sans-serif"
                fontSize={fontSize}
                fill={`url(#${gradId})`}
                stroke={`url(#${gradId})`}
                strokeWidth={6}
              >
                {label}
              </text>
              <text
                x={w - 3}
                y={fontSize * 0.82}
                textAnchor="end"
                fontFamily="'Ma Shan Zheng', sans-serif"
                fontSize={fontSize}
                fill="#3a2415"
              >
                {label}
              </text>
            </svg>
          );
        })()}
    </div>
  );
}
