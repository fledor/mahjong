import { scoreMcrHand, type TileId } from "@mahjong/rules-engine";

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
    const score = scoreMcrHand({ concealed, melds: [], context: {
      winningTile: tiles.at(-1)!, selfDrawn: true, seatWind: "dong", prevalentWind: "dong",
    } });
    if (score) return { tiles, score, points: score.canWin ? score.totalPoints : 0 };
  }
}
