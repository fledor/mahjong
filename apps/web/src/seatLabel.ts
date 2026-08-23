import { seatWindOf, type Seat } from "@mahjong/rules-engine";

export function seatLabel(seat: Seat, dealer: Seat): string {
  const wind = seatWindOf(seat, dealer);
  return wind.charAt(0).toUpperCase() + wind.slice(1);
}
