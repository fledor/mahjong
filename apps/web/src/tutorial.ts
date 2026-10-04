import { getLegalActions, type Action, type GameState, type Ruleset, type Seat, type TileId } from "@mahjong/rules-engine";
import type { MatchConfig } from "@mahjong/protocol";

export type TutorialLayout = "desktop" | "portrait" | "landscape";

/* Portrait falls back to desktop, and landscape to portrait. */
export type PerLayout<T> = T | { desktop: T; portrait?: T; landscape?: T };

export function forLayout<T>(value: PerLayout<T>, layout: TutorialLayout): T {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("desktop" in value)) return value as T;
  if (layout === "landscape") return value.landscape ?? value.portrait ?? value.desktop;
  if (layout === "portrait") return value.portrait ?? value.desktop;
  return value.desktop;
}

export interface TutorialStep {
  text: PerLayout<string>;
  /* Hand, meld, and flower tiles to highlight. */
  highlight?: TileId[];
  /* Elements outlined in orange. */
  ring?: PerLayout<string>;
  /* Elements spotlit one after another, once, ending on the last entry. */
  sequence?: PerLayout<string[]>;
  /* Spotlight centre when it differs from the outlined elements or highlighted hand tiles. */
  target?: PerLayout<string>;
  /* Labelled tile groups drawn in the card. */
  example?: { label: string; tiles: TileId[] }[];
  /* The player's required action, with the exact meld when a claim offers several; steps without one advance with Next. */
  expect?: { type: "discard"; tile: TileId } | { type: "claim"; meld?: TileId[] } | { type: "replace-flower" } | { type: "labels" };
  /* Moves the card out of the centre when the step points there. */
  placement?: "aside";
  /* Skips the step where the element it explains does not exist. */
  desktopOnly?: boolean;
  /* Shows the score card's Play solo and Back to menu buttons. */
  finish?: boolean;
}

export function handTileSelector(tile: TileId, layout: TutorialLayout): string {
  return `${layout === "landscape" ? ".ml-hand-row" : ".hand-row"} [data-tile-id="${tile}"]`;
}

export const ICON = (n: number) => `.corner--right .corner-icon-row > button:nth-child(${n})`;
export const HAND_ROW = { desktop: ".hand-row", landscape: ".ml-hand-row" };
export const INFO_BUTTON = { desktop: ICON(3), portrait: ".portrait-header-info-button", landscape: '.ml-header-icons button[aria-label="Rules & reference"]' };
export const MELD_ROW = { desktop: ".hand-label-float .meld-row", landscape: ".ml-you-melds-row .meld-row" };
export const FIRST_MELD = { desktop: ".hand-label-float .meld-row .meld:first-child", landscape: ".ml-you-melds-row .meld:first-child" };
export const CLAIM_BOX = { desktop: ".action-overlay-card", landscape: ".ml-claim-card" };
export const LANDSCAPE_OPP = (n: number) => `.ml-opp-col > .ml-opp-card:nth-child(${n})`;

export interface TutorialScript {
  ruleset: Ruleset;
  /* Match settings the tutorial table runs with. */
  config: Partial<MatchConfig>;
  /* A fixed deal that opens on the player's first decision. */
  createGame: () => GameState;
  steps: TutorialStep[];
}

export function matchesTutorialStep(step: TutorialStep, action: Action): boolean {
  if (!step.expect) return false;
  if (step.expect.type === "discard") return action.type === "discard" && action.tile === step.expect.tile;
  if (step.expect.type === "replace-flower") return action.type === "replace-flower";
  if (step.expect.type !== "claim" || action.type !== "claim") return false;
  const wanted = step.expect.meld;
  return !wanted || (wanted.length === action.meld.length && [...wanted].sort().join() === [...action.meld].sort().join());
}

export function isGameActionStep(step: TutorialStep): boolean {
  return step.expect !== undefined && step.expect.type !== "labels";
}

export function playerMustAct(game: GameState, seat: Seat): boolean {
  return getLegalActions(game, seat).some((action) => action.type !== "draw");
}

/* Bots pass every claim and discard what they draw, so the stacked wall decides the hand. */
export function tutorialBotAction(game: GameState): Action {
  if (game.phase === "draw") return { type: "draw" };
  if (game.phase === "claim") return { type: "pass" };
  return { type: "discard", tile: game.lastDraw! };
}
