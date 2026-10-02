import { applyAction, buildFullWall, createGame, getLegalActions, type Action, type GameState, type Seat, type TileId } from "@mahjong/rules-engine";

const wan = (rank: number): TileId => rank - 1;
const tiao = (rank: number): TileId => 8 + rank;
const tong = (rank: number): TileId => 17 + rank;
const XI = 29;
const BEI = 30;
const ZHONG = 31;
// Plum matches East, the player's seat as dealer.
const PLUM = 38;

const HAND: TileId[] = [ZHONG, ZHONG, tiao(3), tiao(4), tiao(6), tiao(7), tiao(8), tiao(9), tiao(9), tiao(9), XI, wan(1), BEI];
// Head draws in turn order: the player's flower, then each bot discards the tile it draws.
const DRAWS: TileId[] = [PLUM, ZHONG, 28, tiao(7), tiao(2), XI];
// The flower's replacement comes from the tail of the wall.
const REPLACEMENT = tong(5);

function tutorialWall(): TileId[] {
  const pool = buildFullWall(true);
  for (const tile of [...HAND, ...DRAWS, REPLACEMENT]) pool.splice(pool.indexOf(tile), 1);
  // Flowers sort last, so bot hands are dealt without flower replacements shifting the draws.
  const botHands = pool.splice(0, 39);
  return [...HAND, ...botHands, ...DRAWS, ...pool, REPLACEMENT];
}

export const TUTORIAL_MIN_FAN = 3;

export function createTutorialGame(): GameState {
  const game = createGame({ wall: tutorialWall(), ruleset: "hongkong", minFan: TUTORIAL_MIN_FAN, useFlowers: true });
  return applyAction(game, 0, { type: "draw" });
}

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
  expect?: { type: "discard"; tile: TileId } | { type: "claim" } | { type: "labels" };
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

const DONG = 27;
const SUITED = [wan(1), tiao(3), tiao(4), tiao(6), tiao(7), tiao(8), tiao(9), tong(5)];
const BAMBOO = [tiao(3), tiao(4), tiao(6), tiao(7), tiao(8), tiao(9)];
const HONOURS = [ZHONG, XI, BEI];
const EXAMPLE_HAND = [
  { label: "Chi", tiles: [tiao(2), tiao(3), tiao(4)] },
  { label: "Peng", tiles: [tong(5), tong(5), tong(5)] },
  { label: "Chi", tiles: [wan(7), wan(8), wan(9)] },
  { label: "Peng", tiles: [ZHONG, ZHONG, ZHONG] },
  { label: "Pair", tiles: [XI, XI] },
];
const ICON = (n: number) => `.corner--right .corner-icon-row > button:nth-child(${n})`;
const HAND_ROW = { desktop: ".hand-row", landscape: ".ml-hand-row" };
const INFO_BUTTON = { desktop: ICON(3), portrait: ".portrait-header-info-button", landscape: '.ml-header-icons button[aria-label="Rules & reference"]' };
const MELD_ROW = { desktop: ".hand-label-float .meld-row", landscape: ".ml-you-melds-row .meld-row" };
const FIRST_MELD = { desktop: ".hand-label-float .meld-row .meld:first-child", landscape: ".ml-you-melds-row .meld:first-child" };
const CLAIM_BOX = { desktop: ".action-overlay-card", landscape: ".ml-claim-card" };
const LANDSCAPE_OPP = (n: number) => `.ml-opp-col > .ml-opp-card:nth-child(${n})`;

export const TUTORIAL_STEPS: TutorialStep[] = [
  { text: "Welcome to Mahjong. Four players race to complete a hand. Let's play one together." },
  { text: "This is your hand. Only you can see it.", ring: HAND_ROW },
  { text: "Most tiles belong to one of three suits, each numbered 1 to 9.", highlight: SUITED },
  { text: "Characters: the red symbol below the black Chinese numbers.", highlight: [wan(1)] },
  { text: "Bamboo: count the sticks.", highlight: BAMBOO },
  { text: "Dots: count the circles.", highlight: [tong(5)] },
  { text: "Every tile exists four times in the game.", ring: HAND_ROW },
  { text: "Then there are honour tiles. They have no numbers.", highlight: HONOURS },
  { text: "Winds: East, South, West and North. You hold West and North.", highlight: [XI, BEI] },
  { text: "Dragons: Red, Green and White. You hold two Red Dragons.", highlight: [ZHONG] },
  { text: "Toggle the 中 button to label every tile in English.", ring: 'button[aria-label$="tile labels"]', expect: { type: "labels" } },
  { text: "To win, collect four melds and a pair: 14 tiles. For example:", example: EXAMPLE_HAND },
  { text: "A chi is three in a row of one suit. Your 6-7-8 of bamboo is one.", highlight: [tiao(6), tiao(7), tiao(8)] },
  { text: "A peng is three of a kind. Your 9s of bamboo are one.", highlight: [tiao(9)] },
  {
    text: "A gang is four of a kind. It counts as one meld, and you draw a replacement tile.",
    example: [{ label: "Gang", tiles: [DONG, DONG, DONG, DONG] }],
  },
  {
    text: "Honours can form pengs and gangs, but never a chi.",
    highlight: HONOURS,
    example: [{ label: "Peng", tiles: [ZHONG, ZHONG, ZHONG] }, { label: "Not a chi", tiles: [DONG, 28, XI] }],
  },
  {
    text: "Your first draw was a flower. Flowers aren't part of play: they are set aside and replaced right away. One matching your seat scores a bonus fan, which matters for scoring later.",
    highlight: [PLUM],
    ring: MELD_ROW,
  },
  {
    text: {
      desktop: "You are East, the dealer, so you start. Scores and seat winds are listed here.",
      portrait: "You are East, the dealer, so you start. Your seat wind and score are shown here.",
    },
    ring: { desktop: ".score-box, .score-box .score-row:first-child", portrait: ".hand-label-id", landscape: ".ml-you-card .ml-opp-row" },
  },
  {
    text: {
      desktop: "Play passes counter-clockwise: to your right, across, then left, and back to you.",
      landscape: "Play passes in turn order: Bot 2, Bot 3, Bot 4, and back to you.",
    },
    sequence: {
      desktop: [".hand-row", ".opp--right", ".opp--top", ".opp--left", ".hand-row"],
      landscape: [".ml-you-card", LANDSCAPE_OPP(1), LANDSCAPE_OPP(2), LANDSCAPE_OPP(3), ".ml-you-card"],
    },
  },
  {
    text: "The symbol in the centre is the prevalent wind, East for now. A peng of the prevalent wind or your seat wind scores fan (more points).",
    target: { desktop: ".prompt-glyph", landscape: ".ml-felt-wind-glyph" },
    placement: "aside",
  },
  {
    text: "Tiles left in the wall, which is the draw pile. If it runs out, nobody wins the hand.",
    ring: { desktop: ".stat-pair .stat-box:first-child", portrait: ".portrait-title-box-meta", landscape: ".ml-header-stats > .ml-stat:nth-child(1)" },
  },
  {
    text: "The hand number. The dealer keeps the deal after winning or a draw; otherwise it passes to the next seat. The prevalent wind changes once every seat has dealt.",
    ring: { desktop: ".stat-pair .stat-box:nth-child(2)", portrait: ".portrait-title-box-meta", landscape: ".ml-header-stats > .ml-stat:nth-child(3)" },
  },
  {
    text: {
      desktop: "The fan overview lists every scoring pattern and its value. Games typically require at least 3 fan to declare a winning hand. You can check each pattern in detail during play.",
      portrait: "The info button opens the fan overview: every scoring pattern and its value. Games typically require at least 3 fan to declare a winning hand. You can check each pattern in detail during play.",
    },
    ring: { desktop: ICON(2), portrait: INFO_BUTTON.portrait, landscape: INFO_BUTTON.landscape },
  },
  {
    text: { desktop: "The info button explains the turn order and scoring rules.", portrait: "It also explains the turn order and scoring rules." },
    ring: INFO_BUTTON,
  },
  { text: "Drawing is automatic. The tile you just drew always sits at the right end of your hand.", highlight: [tong(5)] },
  {
    text: "Each turn you draw one tile and discard one. Discard the North wind: tap it, or drag it onto the table.",
    highlight: [BEI],
    expect: { type: "discard", tile: BEI },
  },
  { text: "Discards land in front of each player, visible to everyone.", target: { desktop: ".discard-cell--bottom", landscape: ".ml-zone--bottom" } },
  {
    text: "Bot 2 discarded a Red Dragon. You can claim any discard for a peng, even out of turn. Peng it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  {
    text: "Claimed melds are shown face up and can't be changed later. The only exception: adding the fourth tile turns a peng into a gang.",
    highlight: [ZHONG],
    ring: FIRST_MELD,
  },
  {
    text: "Claims are optional: normally you can also pass. A hand without claimed melds is concealed, and a concealed win scores extra fan.",
  },
  {
    text: "Claiming made it your turn. Discard the 1 of characters.",
    highlight: [wan(1)],
    expect: { type: "discard", tile: wan(1) },
  },
  {
    text: "A chi can only be claimed from the player before you, Bot 4. Chi the 2 of bamboo.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  { text: "When several players want the same discard, a win beats a peng or gang, which beats a chi." },
  { text: "Fan already secured by your exposed melds and flowers.", ring: ".locked-fan-badge", desktopOnly: true },
  { text: "The most fan this hand can still reach.", ring: ".max-fan-badge", desktopOnly: true },
  {
    text: "Hovering any tile highlights every copy you can see, in the discards and in other players' melds. Hover your 7 of bamboo: Bot 3 discarded one.",
    highlight: [tiao(7)],
    target: `.hand-row [data-tile-id="${tiao(7)}"], .discard-cell--top`,
    placement: "aside",
    desktopOnly: true,
  },
  {
    text: {
      desktop: "Hover a tile in your hand to preview what you would wait for if you were to discard it. Then discard the 5 of dots: one West wind will win.",
      portrait: "Discard the 5 of dots. Then one West wind will win.",
    },
    highlight: [tong(5)],
    expect: { type: "discard", tile: tong(5) },
  },
  {
    text: "A West wind! Any discard that completes your hand wins. Claim it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  { text: "You won! Hands score fan for their patterns, and this table needs at least 3.", ring: ".win-score > ul:first-of-type" },
  { text: "Fan sets the points, and the discarder pays them in full. Had you drawn the winning tile yourself, a Zimo button would appear and each opponent would pay half.", ring: ".win-base, .win-payment" },
  { text: "That's the basics. In online games a timer limits each decision. Play a solo game, or head back to the menu.", target: ".win-card .win-actions", finish: true },
];

export function matchesTutorialStep(step: TutorialStep, action: Action): boolean {
  if (!step.expect) return false;
  if (step.expect.type === "discard") return action.type === "discard" && action.tile === step.expect.tile;
  return step.expect.type === "claim" && action.type === "claim";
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
