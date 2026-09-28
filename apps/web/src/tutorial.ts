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

export interface TutorialStep {
  text: string;
  /* Hand, meld, and flower tiles to highlight. */
  highlight?: TileId[];
  /* Elements outlined in orange. */
  ring?: string;
  /* Elements spotlit one after another, once, ending on the last entry. */
  sequence?: string[];
  /* Spotlight centre when it differs from the outlined elements or highlighted hand tiles. */
  target?: string;
  /* Labelled tile groups drawn in the card. */
  example?: { label: string; tiles: TileId[] }[];
  expect?: { type: "discard"; tile: TileId } | { type: "claim" } | { type: "labels" };
  /* Moves the card out of the centre when the step points there. */
  placement?: "top";
  /* Shows the score card's Play solo and Back to menu buttons. */
  finish?: boolean;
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
const CLAIM_BOX = ".action-overlay-card";

export const TUTORIAL_STEPS: TutorialStep[] = [
  { text: "Welcome to Mahjong. Four players race to complete a hand. Let's play one together." },
  { text: "This is your hand. Only you can see it.", ring: ".hand-row" },
  { text: "Most tiles belong to one of three suits, each numbered 1 to 9.", highlight: SUITED },
  { text: "Characters: the red symbol below the number.", highlight: [wan(1)] },
  { text: "Bamboo: count the sticks.", highlight: BAMBOO },
  { text: "Dots: count the circles.", highlight: [tong(5)] },
  { text: "Every tile exists four times.", ring: ".hand-row" },
  { text: "Then there are honour tiles. They have no numbers.", highlight: HONOURS },
  { text: "Winds: East, South, West and North. You hold West and North.", highlight: [XI, BEI] },
  { text: "Dragons: Red, Green and White. You hold two Red Dragons.", highlight: [ZHONG] },
  { text: "Toggle the 中 button to label every tile in English.", ring: ICON(1), expect: { type: "labels" } },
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
    ring: ".hand-label-float .meld-row",
  },
  {
    text: "You are East, the dealer, so you start. Scores and seat winds are listed here.",
    ring: ".score-box, .score-box .score-row:first-child",
  },
  {
    text: "Play passes counter-clockwise: to your right, across, then left, and back to you.",
    sequence: [".hand-row", ".opp--right", ".opp--top", ".opp--left", ".hand-row"],
  },
  {
    text: "The symbol in the centre is the prevalent wind, East for now. A peng of the prevalent wind or your seat wind scores fan (more points).",
    target: ".prompt-glyph",
    placement: "top",
  },
  {
    text: "Tiles left in the wall, which is the draw pile. If it runs out, nobody wins the hand.",
    ring: ".stat-pair .stat-box:first-child",
  },
  {
    text: "The hand number. The dealer keeps the deal after winning or a draw; otherwise it passes to the next seat. The prevalent wind changes once every seat has dealt.",
    ring: ".stat-pair .stat-box:nth-child(2)",
  },
  {
    text: "The fan overview lists every scoring pattern and its value. Games typically require at least 3 fan to declare a winning hand. You can check each pattern in detail during play.",
    ring: ICON(2),
  },
  { text: "The info button explains the turn order and scoring rules.", ring: ICON(3) },
  { text: "Drawing is automatic. The tile you just drew always sits at the right end of your hand.", highlight: [tong(5)] },
  {
    text: "Each turn you draw one tile and discard one. Discard the North wind: tap it, or drag it onto the table.",
    highlight: [BEI],
    expect: { type: "discard", tile: BEI },
  },
  { text: "Discards land in front of each player, visible to everyone.", target: ".discard-cell--bottom" },
  {
    text: "Bot 2 discarded a Red Dragon. You can claim any discard for a peng, even out of turn. Peng it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  {
    text: "Claimed melds are shown face up and can't be changed later. The only exception: adding the fourth tile turns a peng into a gang.",
    highlight: [ZHONG],
    ring: ".hand-label-float .meld-row .meld:first-child",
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
    text: "A chi can only be claimed from the player before you, on your left. Chi the 2 of bamboo.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  { text: "When several players want the same discard, a win beats a peng or gang, which beats a chi." },
  { text: "Fan already secured by your exposed melds and flowers.", ring: ".locked-fan-badge" },
  { text: "The most fan this hand can still reach.", ring: ".max-fan-badge" },
  {
    text: "Hovering any tile highlights every copy you can see, in the discards and in other players' melds. Hover your 7 of bamboo: Bot 3 discarded one.",
    highlight: [tiao(7)],
    target: `.hand-row [data-tile-id="${tiao(7)}"], .discard-cell--top`,
    placement: "top",
  },
  {
    text: "Hover a tile in your hand to preview what you would wait for if you were to discard it. Then discard the 5 of dots: one West wind will win.",
    highlight: [tong(5)],
    expect: { type: "discard", tile: tong(5) },
  },
  {
    text: "A West wind! Any discard that completes your hand wins. Claim it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  { text: "You won! Hands score fan for their patterns, and this table needs at least 3.", ring: ".win-score > ul:first-of-type" },
  { text: "Fan sets the points. The discarder pays you, double because you are the dealer. Had you drawn the winning tile yourself, a Zimo button would appear and all three would pay.", ring: ".win-base, .win-payment" },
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
