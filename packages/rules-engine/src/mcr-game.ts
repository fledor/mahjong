import { MCR_PATTERN_BY_ID, type McrPatternId } from "./mcr-patterns.js";
import { scoreMcrHand } from "./mcr-scoring.js";
import { seatWindOf, SEATS, type GameState, type MeldedSet, type PlayerState, type Seat } from "./state.js";
import type { SettlementPayment } from "./settlement.js";
import type { McrScore } from "./mcr-types.js";
import { isDragon, isTerminal, isWind, windOf, type TileId, type WindName } from "./tiles.js";

export interface McrLockedEntry {
  name: string;
  points: number;
  tiles: TileId[];
}

const GANG_COMBINATION: Record<string, McrPatternId> = {
  "1,0": "melded-gang", "0,1": "concealed-gang",
  "2,0": "two-melded-gangs", "0,2": "two-concealed-gangs",
};

/* Qualifying points the declared melds already guarantee. Any exclusion that later drops one of
 * these comes from a pattern worth more, so the sum never overstates the final score. Flower points
 * are left out because they do not count toward the eight-point minimum. */
export function lockedInMcrPoints(melds: readonly MeldedSet[], seatWind: WindName, prevalentWind: WindName): { points: number; entries: McrLockedEntry[] } {
  const entries: McrLockedEntry[] = [];
  const add = (id: McrPatternId, tiles: TileId[], points: number = MCR_PATTERN_BY_ID[id].points) =>
    entries.push({ name: MCR_PATTERN_BY_ID[id].name, points, tiles });
  for (const meld of melds) {
    if (meld.kind === "chi") continue;
    const tile = meld.tiles[0]!;
    const tiles = [...meld.tiles];
    if (isDragon(tile)) add("dragon-peng", tiles);
    else if (isWind(tile) && (windOf(tile) === seatWind || windOf(tile) === prevalentWind)) {
      if (windOf(tile) === prevalentWind) add("prevalent-wind", tiles);
      if (windOf(tile) === seatWind) add("seat-wind", tiles);
    } else if (isWind(tile) || isTerminal(tile)) add("terminal-honor-peng", tiles);
  }
  const gangs = melds.filter((meld) => meld.kind === "gang");
  const melded = gangs.filter((meld) => meld.exposed).length;
  const gangTiles = gangs.flatMap((meld) => meld.tiles);
  if (gangs.length >= 4) add("four-gangs", gangTiles);
  else if (gangs.length === 3) add("three-gangs", gangTiles);
  // Matches the scorer's six-point variant of Two Melded Gangs.
  else if (gangs.length === 2 && melded === 1) entries.push({ name: "Concealed and Melded Gang", points: 6, tiles: gangTiles });
  else if (gangs.length > 0) add(GANG_COMBINATION[`${melded},${gangs.length - melded}`]!, gangTiles);
  return { points: entries.reduce((sum, entry) => sum + entry.points, 0), entries };
}

export function publicCopies(state: GameState, tile: TileId): number {
  return state.players.reduce((sum, player) => sum
    + player.discards.filter(value => value === tile).length
    + player.melds.filter(meld => meld.exposed).flatMap(meld => meld.tiles).filter(value => value === tile).length, 0);
}

export function prospectiveMcrScore(
  state: GameState, seat: Seat, player: PlayerState, selfDrawn: boolean,
  winningTile: TileId | null, robbingGang = false, incomingAlreadyPublic = false,
): McrScore | null {
  if (winningTile === null) return null;
  const concealed = Uint8Array.from(player.concealed);
  if (!selfDrawn) concealed[winningTile]!++;
  return scoreMcrHand({ concealed, melds: player.melds, context: {
    winningTile, selfDrawn, flowers: player.flowers,
    seatWind: seatWindOf(seat, state.dealer), prevalentWind: state.prevalentWind,
    lastTile: publicCopies(state, winningTile) - (incomingAlreadyPublic && !robbingGang ? 1 : 0) === 3,
    lastDraw: state.wallExhausted,
    replacementWin: selfDrawn && state.drawProvenance === "gang",
    robbingGang,
  } });
}

export function scoreMcrWinner(state: GameState): McrScore | null {
  const { win } = state;
  if (state.ruleset !== "mcr" || !win) return null;
  return prospectiveMcrScore(state, win.seat, state.players[win.seat]!, win.type === "zimo", win.tile, win.robbingGang, win.type === "hu");
}

export interface McrSettlement {
  ruleset: "mcr";
  winner: Seat;
  winnerType: "hu" | "zimo";
  points: number;
  deltas: number[];
  base: number;
  payments: SettlementPayment[];
}

/* Every opponent pays eight; the hand value is paid by the discarder, or by everyone on a
 * self-draw. */
export function settleMcrScore(state: GameState): McrSettlement | null {
  const score = scoreMcrWinner(state);
  const { win } = state;
  if (!score?.canWin || !win || (win.type === "hu" && win.discarder === null)) return null;
  const deltas = [0, 0, 0, 0];
  const payments: SettlementPayment[] = [];
  for (const seat of SEATS) {
    if (seat === win.seat) continue;
    const points = 8 + (win.type === "zimo" || seat === win.discarder ? score.totalPoints : 0);
    deltas[seat] = -points;
    deltas[win.seat]! += points;
    payments.push({ seat, points });
  }
  return { ruleset: "mcr", winner: win.seat, winnerType: win.type, base: score.totalPoints, points: deltas[win.seat]!, deltas, payments };
}
