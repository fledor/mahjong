import { decomposeStandardHand, type MeldType } from "./decomposition.js";
import { TILE_TYPE_COUNT, canStartChi, isTerminalOrHonor, type TileId } from "./tiles.js";

export interface FixedMeld {
  kind: "chi" | "peng" | "gang";
  tiles: readonly TileId[];
  exposed: boolean;
}

export interface HandGroup {
  type: MeldType | "gang";
  tile: TileId;
  exposed: boolean;
  fixedIndex: number | null;
}

export interface StructuredHand {
  concealed: ArrayLike<number>;
  melds: readonly FixedMeld[];
}

export function groupTiles(group: Pick<HandGroup, "type" | "tile">): TileId[] {
  if (group.type === "chi") return [group.tile, group.tile + 1, group.tile + 2];
  return Array<TileId>(group.type === "pair" ? 2 : group.type === "gang" ? 4 : 3).fill(group.tile);
}

export function physicalHandCounts(hand: StructuredHand): Uint8Array | null {
  if (hand.concealed.length !== TILE_TYPE_COUNT || hand.melds.length > 4) return null;
  const counts = new Uint8Array(TILE_TYPE_COUNT);
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = hand.concealed[tile]!;
    if (!Number.isInteger(count) || count < 0 || count > 4) return null;
    counts[tile] = count;
  }
  for (const meld of hand.melds) {
    const tiles = [...meld.tiles].sort((a, b) => a - b);
    const first = tiles[0];
    if (first === undefined || tiles.length !== (meld.kind === "gang" ? 4 : 3)) return null;
    if (meld.kind === "chi") {
      if (!canStartChi(first) || tiles[1] !== first + 1 || tiles[2] !== first + 2) return null;
    } else if (tiles.some(tile => tile !== first)) return null;
    for (const tile of tiles) {
      if (!Number.isInteger(tile) || tile < 0 || tile >= TILE_TYPE_COUNT || ++counts[tile]! > 4) return null;
    }
  }
  return counts;
}

export function decomposeHand(hand: StructuredHand): HandGroup[][] {
  if (!physicalHandCounts(hand)) return [];
  const concealedCount = Array.from(hand.concealed).reduce((sum, count) => sum + count, 0);
  if (concealedCount !== (4 - hand.melds.length) * 3 + 2) return [];
  const fixed: HandGroup[] = hand.melds.map((meld, fixedIndex) => ({
    type: meld.kind,
    tile: Math.min(...meld.tiles),
    exposed: meld.exposed,
    fixedIndex,
  }));
  return decomposeStandardHand(hand.concealed).map(groups => [
    ...groups.map(group => ({ ...group, exposed: false, fixedIndex: null })),
    ...fixed,
  ]);
}

export function isThirteenOrphans(counts: ArrayLike<number>): boolean {
  if (!physicalHandCounts({ concealed: counts, melds: [] })) return false;
  let pairs = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = counts[tile]!;
    if (!isTerminalOrHonor(tile)) {
      if (count !== 0) return false;
    } else if (count === 2) pairs++;
    else if (count !== 1) return false;
  }
  return pairs === 1;
}
