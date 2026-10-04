import { applyAction, buildFullWall, createGame, type GameState, type TileId } from "@mahjong/rules-engine";
import { CLAIM_BOX, HAND_ROW, ICON, INFO_BUTTON, type TutorialScript, type TutorialStep } from "../tutorial";

const wan = (rank: number): TileId => rank - 1;
const NAN = 28;
const XI = 29;
const DONG = 27;
const BEI = 30;
const ZHONG = 31;
const FA = 32;
const FLOWER = 34;

// Final hand: a claimed peng of 4 characters, 1-2-3 and 5-6-7 of characters, a pair of 8s and a pair of
// Red Dragons. The 8 completes a hand worth 7 (Half Flush and Self-Drawn), which cannot win; after
// discarding it, a Red Dragon wins for 8 (Half Flush and Dragon Peng).
const HAND: TileId[] = [wan(1), wan(2), wan(3), wan(5), wan(6), wan(7), wan(8), wan(8), ZHONG, ZHONG, wan(4), wan(4), BEI];
// Head draws in turn order: the player's flower, Bot 2's 4 to peng, one discard from each bot, the
// player's 8, then Bot 2's Red Dragon.
const DRAWS: TileId[] = [FLOWER, wan(4), NAN, XI, DONG, wan(8), ZHONG];
// The flower's replacement comes from the tail of the wall.
const REPLACEMENT = FA;

function tutorialWall(): TileId[] {
  const pool = buildFullWall(true);
  for (const tile of [...HAND, ...DRAWS, REPLACEMENT]) pool.splice(pool.indexOf(tile), 1);
  // Flowers sort last, so bot hands are dealt without flower replacements shifting the draws.
  const botHands = pool.splice(0, 39);
  return [...HAND, ...botHands, ...DRAWS, ...pool, REPLACEMENT];
}

function createGameState(): GameState {
  return applyAction(createGame({ wall: tutorialWall(), ruleset: "mcr" }), 0, { type: "draw" });
}

const STEPS: TutorialStep[] = [
  { text: "Welcome back. MCR uses the melds, claims and turn order you know from Hong Kong. Scoring works differently. Let's play a hand." },
  { text: "You hold 13 tiles, and a win is four melds and a pair, as in Hong Kong.", ring: HAND_ROW },
  { text: "Every scoring pattern has a fixed value in points, and a hand's points add up. You need at least 8 points to win." },
  {
    text: {
      desktop: "The points overview lists every pattern and its value. You can check each pattern in detail during play.",
      portrait: "The info button opens the points overview: every pattern and its value. You can check each pattern in detail during play.",
    },
    ring: { desktop: ICON(2), portrait: INFO_BUTTON.portrait, landscape: INFO_BUTTON.landscape },
  },
  {
    text: "Two patterns you will meet: a Dragon Peng is worth 2 points. A Half Flush, one suit plus honours, is worth 6.",
    example: [
      { label: "Dragon Peng", tiles: [ZHONG, ZHONG, ZHONG] },
      { label: "Half Flush", tiles: [wan(1), wan(2), wan(3), wan(5), wan(6), wan(7), ZHONG, ZHONG] },
    ],
  },
  {
    text: "Your first draw was a flower. Replace sets it aside for 1 point and draws from the end of the wall. Discard throws it away: no point, no draw, and your turn ends. That suits a hand no new tile could improve. Replace it.",
    ring: CLAIM_BOX,
    expect: { type: "replace-flower" },
  },
  { text: "Each flower is worth 1 point, but flowers never count toward the 8 you need." },
  {
    text: "You are East, the dealer, so you start. Discard the North wind: tap it, or drag it onto the table.",
    highlight: [BEI],
    expect: { type: "discard", tile: BEI },
  },
  {
    text: "Bot 2 discarded a 4 of characters. Peng it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  {
    text: "Discard the Green Dragon.",
    highlight: [FA],
    expect: { type: "discard", tile: FA },
  },
  {
    text: "You drew an 8 of characters. Your hand is complete, but it is worth only 7 points: Half Flush 6 and Self-Drawn 1. Below 8, you can't win. Discard the 8.",
    highlight: [wan(8)],
    ring: ".mcr-qualification",
    expect: { type: "discard", tile: wan(8) },
  },
  {
    text: "You are waiting again. An 8 of characters would still be worth too little, but a Red Dragon turns your pair into a Dragon Peng for 2 more points.",
    highlight: [ZHONG],
  },
  {
    text: "A Red Dragon! It completes the hand for 8 points. Claim it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  { text: "You won! Half Flush 6 and Dragon Peng 2 make 8. The flower's 1 point counts only for payment.", ring: ".win-score > ul:first-of-type" },
  {
    text: "The discarder pays 8 plus the hand's value; the other two pay 8 each. On a self-draw, all three pay 8 plus the hand's value.",
    ring: ".win-payment",
  },
  { text: "That's the basics. Play a solo game, or head back to the menu.", target: ".win-card .win-actions", finish: true },
];

export const MCR_TUTORIAL: TutorialScript = {
  ruleset: "mcr",
  config: {},
  createGame: createGameState,
  steps: STEPS,
};
