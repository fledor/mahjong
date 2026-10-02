import { seatWindOf, type Seat, type WindName } from "@mahjong/rules-engine";
import type { LobbySeat } from "@mahjong/protocol";
import type { Side } from "./boardMath";

/* Seat positions are relative to the viewer, including in multiplayer. */
const SIDE_BY_OFFSET: readonly Side[] = ["bottom", "right", "top", "left"];

export function seatForSide(side: Side, mySeat: Seat): Seat {
  return (((SIDE_BY_OFFSET.indexOf(side) + mySeat) % 4) as Seat);
}

export function sideForSeat(seat: Seat, mySeat: Seat): Side {
  return SIDE_BY_OFFSET[(seat - mySeat + 4) % 4]!;
}

export const WIND_GLYPH: Record<WindName, string> = { dong: "東", nan: "南", xi: "西", bei: "北" };

export const WIND_PINYIN: Record<WindName, string> = { dong: "DONG", nan: "NAN", xi: "XI", bei: "BEI" };

export const WIND_ENGLISH: Record<WindName, string> = { dong: "EAST", nan: "SOUTH", xi: "WEST", bei: "NORTH" };

/* Bots are numbered by absolute seat so every viewer sees the same name. */
export function seatDisplayName(seat: Seat, mySeat: Seat, lobbySeats?: (LobbySeat | null)[]): string {
  if (seat === mySeat) return lobbySeats?.[seat]?.name?.toUpperCase() ?? "YOU";
  const real = lobbySeats?.[seat]?.name;
  if (real) return real.toUpperCase();
  return `BOT ${seat + 1}`;
}

/* The viewer's own seat reads "YOUR TURN" rather than "YOU'S TURN". */
export function turnAnnouncement(seat: Seat, mySeat: Seat, lobbySeats?: (LobbySeat | null)[]): string {
  if (seat === mySeat) return "YOUR TURN";
  return `${seatDisplayName(seat, mySeat, lobbySeats).toUpperCase()}'S TURN`;
}

export function seatLabel(seat: Seat, dealer: Seat): string {
  const wind = seatWindOf(seat, dealer);
  return wind.charAt(0).toUpperCase() + wind.slice(1);
}
