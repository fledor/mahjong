import type { HandGroup, StructuredHand } from "./hand-structure.js";
import type { TileId, WindName } from "./tiles.js";
import type { McrPatternId } from "./mcr-patterns.js";

export interface McrContext {
  winningTile: TileId;
  selfDrawn: boolean;
  seatWind: WindName;
  prevalentWind: WindName;
  flowers?: readonly TileId[];
  lastTile?: boolean;
  lastDraw?: boolean;
  replacementWin?: boolean;
  robbingGang?: boolean;
}

export interface McrHand extends StructuredHand {
  // The winning tile is included in concealed counts, never in a fixed meld.
  context: McrContext;
}

export interface McrGroup extends Omit<HandGroup, "type"> {
  type: HandGroup["type"] | "knitted" | "single";
  tiles: TileId[];
}

export interface McrDecomposition {
  kind: "standard" | "seven-pairs" | "thirteen-orphans" | "knitted-straight" | "honors-knitted";
  groups: McrGroup[];
}

export interface McrEntry {
  id: McrPatternId;
  name: string;
  points: number;
  groups: number[];
  tiles: TileId[];
}

export interface McrScore {
  ruleset: "mcr";
  rulesVersion: "wmo-2014";
  qualifyingPoints: number;
  flowerPoints: number;
  totalPoints: number;
  canWin: boolean;
  entries: McrEntry[];
  decomposition: McrDecomposition;
  winningGroup: number;
}
