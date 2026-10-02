import { decomposeStandardHand, parseTile, seatWindOf, type GameState, type TileId } from "@mahjong/rules-engine";

export function winningPatternIndices(game: GameState, name: string, tiles: TileId[]): Set<number> {
  if (game.winner === null) return new Set();
  const player = game.players[game.winner]!;
  const counts = Uint8Array.from(player.concealed);
  if (game.winnerType === "hu" && game.winningTile !== null) counts[game.winningTile]!++;
  const wanted: number[] = [];
  const dragons: Record<string, string> = { "Red Dragon": "zhong", "Green Dragon": "fa", "White Dragon": "bai" };
  if (name === "All Pengs" || name === "All Chi" || name === "All Gangs" || name === "Four Concealed Pengs") {
    const type = name === "All Chi" ? "chi" : "peng";
    const groups = decomposeStandardHand(counts).find(parts => parts.every(part => part.type === "pair" || part.type === type));
    for (const group of groups ?? []) {
      if (group.type === "pair") continue;
      wanted.push(...(group.type === "chi" ? [group.tile, group.tile + 1, group.tile + 2] : [group.tile, group.tile, group.tile]));
    }
    for (const meld of player.melds) wanted.push(...meld.tiles);
  } else if (dragons[name]) {
    wanted.push(...tiles.filter(tile => tile === parseTile(dragons[name]!)));
  } else if (name === "Seat Wind" || name === "Prevalent Wind") {
    const wind = name === "Seat Wind" ? seatWindOf(game.winner, game.dealer) : game.prevalentWind;
    wanted.push(...tiles.filter(tile => tile === parseTile(wind)));
  } else if (name.includes("Three Dragons")) {
    wanted.push(...tiles.filter(tile => tile >= 31 && tile <= 33));
  } else if (name.includes("Four Winds")) {
    wanted.push(...tiles.filter(tile => tile >= 27 && tile <= 30));
  } else if (["Zimo (self-draw)", "Win by Gang", "Win by Double Gang", "Robbing the Gang", "Win by Last Catch"].includes(name)) {
    if (game.winningTile !== null) wanted.push(game.winningTile);
  } else if (name === "Complete Seasons") {
    wanted.push(...tiles.filter(tile => tile >= 34 && tile <= 37));
  } else if (name === "Complete Flowers") {
    wanted.push(...tiles.filter(tile => tile >= 38));
  } else if (name === "Flower") {
    const seatIndex = (game.winner - game.dealer + 4) % 4;
    wanted.push(...tiles.filter(tile => tile === 34 + seatIndex || tile === 38 + seatIndex));
  } else if (name === "Flower Hand" || name === "Eight Immortals") {
    wanted.push(...player.flowers);
  } else if (name !== "No Flowers" && name !== "Consecutive Dealer") {
    wanted.push(...tiles.filter(tile => tile < 34));
  }
  const remaining = [...wanted];
  return new Set(tiles.flatMap((tile, index) => {
    const match = remaining.indexOf(tile);
    if (match < 0) return [];
    remaining.splice(match, 1);
    return [index];
  }));
}
