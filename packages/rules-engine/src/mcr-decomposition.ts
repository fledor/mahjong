import { decomposeStandardHand } from "./decomposition.js";
import { decomposeHand, isThirteenOrphans, physicalHandCounts, type HandGroup, type StructuredHand } from "./hand-structure.js";
import type { McrDecomposition, McrGroup } from "./mcr-types.js";
import { TILE_TYPE_COUNT, type TileId } from "./tiles.js";

export const KNITTED_SEQUENCES: readonly TileId[][] = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
].map(suits => suits.flatMap((suit, offset) => [0, 3, 6].map(rank => suit * 9 + rank + offset)));

export function groupTiles(group: Pick<HandGroup, "type" | "tile">): TileId[] {
  if (group.type === "chi") return [group.tile, group.tile + 1, group.tile + 2];
  return Array<TileId>(group.type === "pair" ? 2 : group.type === "gang" ? 4 : 3).fill(group.tile);
}

const withTiles = (group: HandGroup): McrGroup => ({ ...group, tiles: groupTiles(group) });

export function decomposeMcrHand(hand: StructuredHand): McrDecomposition[] {
  if (!physicalHandCounts(hand)) return [];
  if (Array.from(hand.concealed).reduce((sum, n) => sum + n, 0) !== 14 - 3 * hand.melds.length) return [];
  const result: McrDecomposition[] = decomposeHand(hand).map(groups => ({ kind: "standard", groups: groups.map(withTiles) }));
  const counts = hand.concealed;
  if (hand.melds.length === 0) {
    if (Array.from(counts).every(n => n % 2 === 0)) {
      const groups: McrGroup[] = [];
      for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
        for (let n = 0; n < counts[tile]!; n += 2) groups.push(withTiles({ type: "pair", tile, exposed: false, fixedIndex: null }));
      }
      result.push({ kind: "seven-pairs", groups });
    }
    if (isThirteenOrphans(counts)) {
      result.push({ kind: "thirteen-orphans", groups: Array.from(counts).flatMap((n, tile) => n ? [{ type: n === 2 ? "pair" as const : "single" as const, tile, tiles: Array<TileId>(n).fill(tile), exposed: false, fixedIndex: null }] : []) });
    }
    if (Array.from(counts).every(n => n <= 1) && KNITTED_SEQUENCES.some(seq => Array.from(counts).every((n, tile) => !n || tile >= 27 || seq.includes(tile)))) {
      result.push({ kind: "honors-knitted", groups: Array.from(counts).flatMap((n, tile) => n ? [{ type: "single" as const, tile, tiles: [tile], exposed: false, fixedIndex: null }] : []) });
    }
  }
  if (hand.melds.length <= 1) {
    for (const seq of KNITTED_SEQUENCES) {
      if (!seq.every(tile => counts[tile]! > 0)) continue;
      const remainder = Uint8Array.from(counts);
      for (const tile of seq) remainder[tile]!--;
      for (const split of decomposeStandardHand(remainder)) {
        const groups: McrGroup[] = [
          { type: "knitted", tile: seq[0]!, tiles: [...seq], exposed: false, fixedIndex: null },
          ...split.map(group => withTiles({ ...group, exposed: false, fixedIndex: null })),
          ...hand.melds.map((meld, fixedIndex) => withTiles({ type: meld.kind, tile: Math.min(...meld.tiles), exposed: meld.exposed, fixedIndex })),
        ];
        result.push({ kind: "knitted-straight", groups });
      }
    }
  }
  return result;
}

export function mcrStructuralWaits(hand: StructuredHand): TileId[] {
  const counts = Uint8Array.from(hand.concealed);
  const result: TileId[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    counts[tile]!++;
    if (decomposeMcrHand({ concealed: counts, melds: hand.melds }).length) result.push(tile);
    counts[tile]!--;
  }
  return result;
}
