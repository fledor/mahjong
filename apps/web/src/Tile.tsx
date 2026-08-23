import { useContext, type CSSProperties } from "react";
import { TileLabelContext } from "./TileLabelContext";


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


const WIND_LABEL: Record<string, string> = { 東: "E", 南: "S", 西: "W", 北: "N" };
const DRAGON_LABEL: Record<string, string> = { 中: "R", 發: "G", 白: "W" };

function cornerLabel(suit: TileSuit, num: number, ch: string): string | null {
  if (suit !== "h") return String(num);
  return WIND_LABEL[ch] ?? DRAGON_LABEL[ch] ?? null;
}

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
  const showLabel = useContext(TileLabelContext);
  const label = showLabel && !faceDown ? cornerLabel(suit, n, ch) : null;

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

  const isFlower = suit === "h" && FLOWER_SVG[ch] != null;
  const svgName = faceDown
    ? null
    : suit === "h"
      ? (isFlower ? FLOWER_SVG[ch] : HONOR_SVG[ch])
      : `${SUIT_SVG[suit]}${n}`;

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
            filter: isFlower ? undefined : "sepia(.22) saturate(.86) contrast(1.04) brightness(.98)",
            pointerEvents: "none",
          }}
        />
      )}
      {label && (
        <span
          style={{
            position: "absolute",
            top: 1,
            right: 2,
            fontFamily: "'Silkscreen', monospace",
            fontWeight: 700,
            fontSize: Math.max(10, Math.round(h * 0.26)),
            lineHeight: 1,
            color: "#7a4a1e",
            WebkitTextStroke: "4px #f4e5c6",
            paintOrder: "stroke fill",
            pointerEvents: "none",
          }}
        >
          {label}
        </span>
      )}
    </div>
  );
}
