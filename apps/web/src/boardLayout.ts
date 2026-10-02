import { type Ruleset } from "@mahjong/rules-engine";

/* Reserve the maximum hand size, including a draw, so live tile counts cannot resize the board. */
export function maxHandTiles(ruleset: Ruleset): number {
  return ruleset === "wenzhou" ? 17 : 14;
}

export const HAND_TILE_W = 56;

export const HAND_TILE_H = 78;

/* Larger natural tiles preserve legibility after mobile scaling. */
export const MOBILE_HAND_TILE_W = 65;

export const MOBILE_HAND_TILE_H = 90;

export const HAND_GAP = 5;

export const HAND_PAD_X = 18;

export const HAND_PAD_Y = 14;

/* Reserve the drawn-tile gap even before a tile is drawn to keep the row width stable. */
export const DRAWN_GAP = 10;

export const FLASH_TILE_W = 72;

export const FLASH_TILE_H = 98;

/* Compensate for the smaller board scale on mobile. */
export const MOBILE_FLASH_TILE_W = 100;

export const MOBILE_FLASH_TILE_H = 136;

export const FLASH_DURATION_MS = 700;

// The flash's ease-out looks settled before it ends, so the sound plays early.
export const DISCARD_SOUND_DELAY_MS = 460;

// Reserve full hands and meld capacity so exposing a meld cannot move the surrounding board.
