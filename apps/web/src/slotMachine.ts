import { scoreMcrHand, type FixedMeld, type TileId } from "@mahjong/rules-engine";

export function titleClickWindow(clicks: number[], now: number): number[] {
  return [...clicks.filter(time => now - time <= 8000), now];
}

export function spinMahjongHand(random = Math.random) {
  const pick = (n: number) => Math.floor(random() * n);
  const theme = pick(40);
  const suit = pick(3) * 9;
  for (;;) {
    let tiles: TileId[] = [];
    if (theme === 0) {
      tiles = [0, 8, 9, 17, 18, 26, 27, 28, 29, 30, 31, 32, 33];
      tiles.push(tiles[pick(13)]!);
    } else if (theme === 1) {
      tiles = [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, pick(9)].map(rank => suit + rank);
    } else if (theme < 6) {
      const pairs = new Set<number>();
      while (pairs.size < 7) pairs.add(pick(34));
      tiles = [...pairs].flatMap(tile => [tile, tile]);
    } else {
      const flush = theme < 14;
      const allPengs = theme >= 14 && theme < 22;
      for (let group = 0; group < 4; group++) {
        if (allPengs || pick(4) === 0) {
          const tile = flush ? suit + pick(9) : pick(34);
          tiles.push(tile, tile, tile);
        } else {
          const tile = (flush ? suit : pick(3) * 9) + pick(7);
          tiles.push(tile, tile + 1, tile + 2);
        }
      }
      const pair = flush ? suit + pick(9) : pick(34);
      tiles.push(pair, pair);
    }
    const concealed = new Uint8Array(34);
    for (const tile of tiles) concealed[tile]!++;
    if (concealed.some(count => count > 4)) continue;
    const melds: FixedMeld[] = [];
    const exposed = tiles.map(() => false);
    if (theme >= 6) {
      for (let group = 0; group < 4; group++) {
        if (pick(2) === 0) continue;
        const start = group * 3;
        const groupTiles = tiles.slice(start, start + 3);
        melds.push({ kind: groupTiles[0] === groupTiles[1] ? "peng" : "chi", tiles: groupTiles, exposed: true });
        for (let offset = 0; offset < 3; offset++) {
          concealed[groupTiles[offset]!]!--;
          exposed[start + offset] = true;
        }
      }
    }
    // The winning tile is any concealed tile, so the wait varies instead of always being the pair.
    const concealedTiles = tiles.filter((_, index) => !exposed[index]);
    const winds = ["dong", "nan", "xi", "bei"] as const;
    const context = {
      winningTile: concealedTiles[pick(concealedTiles.length)]!, selfDrawn: pick(2) === 0,
      seatWind: winds[pick(4)]!, prevalentWind: winds[pick(4)]!,
    };
    const score = scoreMcrHand({ concealed, melds, context });
    if (score) return { tiles, exposed, concealed, melds, context, score, points: score.canWin ? score.totalPoints : 0 };
  }
}
