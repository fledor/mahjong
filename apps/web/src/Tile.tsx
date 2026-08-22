import type { CSSProperties } from "react";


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

const FLOWER_CHARS = new Set(["春", "夏", "秋", "冬", "梅", "蘭", "菊", "竹"]);
const FLOWER_COLOR = "#a8762f";

export function Tile({
  face,
  w = 56,
  h = 78,
  faceDown = false,
  dir = "up",
  highlight = false,
  onClick,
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
  onClick?: () => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  style?: CSSProperties;
}) {
  const suit = face.suit;
  const n = face.num ?? 0;
  const ch = face.ch ?? "";
  const r = Math.max(2, Math.round(h * 0.06));

  let shadow: string;
  if (dir === "left") shadow = "3px 0 0 #4c2011, 6px 0 0 #341509, 8px 2px 10px rgba(0,0,0,.45)";
  else if (dir === "right")
    shadow = "-3px 0 0 #4c2011, -6px 0 0 #341509, -8px 2px 10px rgba(0,0,0,.45)";
  else if (faceDown) shadow = "0 2px 0 #1f4433, 0 4px 0 #14301f, 0 6px 8px rgba(0,0,0,.5)";
  else if (h > 60) shadow = "0 3px 0 #c8a86f, 0 7px 0 #9a7c4a, 0 12px 18px rgba(0,0,0,.55)";
  else shadow = "0 2px 0 #c8a86f, 0 4px 0 #9a7c4a, 0 6px 8px rgba(0,0,0,.4)";

  const ring = highlight ? ", 0 0 0 2px #e8a33d, 0 0 18px rgba(232,163,61,.6)" : "";
  const faceBg = highlight ? "linear-gradient(#fffaf0, #f4e5c6)" : "linear-gradient(#fdf6e6, #edddbe)";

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
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        transition: "box-shadow .1s steps(2, end)",
        cursor: onClick ? "pointer" : undefined,
      };

  const isFlower = suit === "h" && FLOWER_CHARS.has(ch);
  const svgName = !faceDown && !isFlower ? (suit === "h" ? HONOR_SVG[ch] : `${SUIT_SVG[suit]}${n}`) : null;

  return (
    <div
      style={{ ...boxStyle, ...style }}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      role={onClick ? "button" : undefined}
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
            filter: "sepia(.22) saturate(.86) contrast(1.04) brightness(.98)",
            pointerEvents: "none",
          }}
        />
      )}
      {isFlower && (
        <span
          style={{
            fontFamily: "'Noto Serif SC', serif",
            fontWeight: 700,
            fontSize: Math.round(h * 0.5),
            lineHeight: 1,
            color: FLOWER_COLOR,
          }}
        >
          {ch}
        </span>
      )}
    </div>
  );
}
