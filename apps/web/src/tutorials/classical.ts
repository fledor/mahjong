import { applyAction, buildFullWall, CLASSICAL_DEAD_WALL_SIZE, createGame, type GameState, type TileId } from "@mahjong/rules-engine";
import { CLAIM_BOX, ICON, INFO_BUTTON, MELD_ROW, type TutorialScript, type TutorialStep } from "../tutorial";

const wan = (rank: number): TileId => rank - 1;
const tiao = (rank: number): TileId => 8 + rank;
const tong = (rank: number): TileId => 17 + rank;
const NAN = 28;
const XI = 29;
const BEI = 30;
const ZHONG = 31;
const FA = 32;
const BAI = 33;
const SPRING = 34;

// Final hand: an exposed Red Dragon peng, a concealed peng of 9 tong, 1-2-3 characters, 5-6-7
// tiao and a pair of 5 characters, won on a discard: 40 points × 2 = 80.
const HAND: TileId[] = [wan(1), wan(2), wan(3), tiao(5), tiao(6), tiao(7), tong(9), tong(9), tong(9), ZHONG, ZHONG, BEI, wan(5)];
// Bot 3 holds a concealed Green Dragon peng (16) and Bot 4 a White Dragon pair (2); Bot 2 holds
// nothing that scores.
const BOT_HANDS: TileId[][] = [
  [wan(2), wan(4), wan(6), wan(9), tiao(3), tiao(8), tong(1), tong(3), tong(5), tong(7), tiao(2), tiao(4), tong(6)],
  [FA, FA, FA, tiao(1), tiao(9), tong(4), tong(8), wan(3), wan(7), wan(6), tiao(2), tong(3), wan(9)],
  [BAI, BAI, wan(1), wan(4), wan(9), tiao(2), tiao(3), tiao(6), tiao(8), tong(1), tong(5), tong(6), tong(7)],
];
// Head draws in turn order: the player's spring, Bot 2's Red Dragon to peng, one discard each from
// Bot 2 and Bot 3, then Bot 4's 5 of characters.
const DRAWS: TileId[] = [SPRING, ZHONG, XI, NAN, wan(5)];
// Flower replacements come from the end of the live wall, just before the dead wall.
const REPLACEMENT = wan(8);

function tutorialWall(): TileId[] {
  const pool = buildFullWall(true);
  for (const tile of [...HAND, ...BOT_HANDS.flat(), ...DRAWS, REPLACEMENT]) pool.splice(pool.indexOf(tile), 1);
  // Flowers sort last, so the dead wall at the very end holds the remaining ones.
  const deadWall = pool.splice(pool.length - CLASSICAL_DEAD_WALL_SIZE);
  return [...HAND, ...BOT_HANDS.flat(), ...DRAWS, ...pool, REPLACEMENT, ...deadWall];
}

function createGameState(): GameState {
  return applyAction(createGame({ wall: tutorialWall(), ruleset: "classical" }), 0, { type: "draw" });
}

// The wall count shows the live wall, which ends where the dead wall begins.
const WALL_COUNT = { desktop: ".stat-pair .stat-box:first-child", portrait: ".portrait-title-box-meta", landscape: ".ml-header-stats > .ml-stat:nth-child(1)" };

const STEPS: TutorialStep[] = [
  { text: "Welcome back. Classical mahjong uses the melds, claims and turn order you know from Hong Kong. Scoring differs: every hand scores, not only the winner's. Let's play a hand." },
  { text: "A hand's score is its points times its multipliers. Pengs, gangs, some pairs and flowers give points; patterns multiply them, each ×2 or more." },
  {
    text: "Your three 9s of dots are a concealed peng: 8 points. Exposed it would score 4. Pengs of 2 to 8 score half as much as pengs of 1s, 9s and honors.",
    highlight: [tong(9)],
  },
  {
    text: "A peng of dragons, of your seat wind or of the prevalent wind doubles the score. Your two Red Dragons are halfway there.",
    highlight: [ZHONG],
    example: [{ label: "Dragon peng: ×2", tiles: [ZHONG, ZHONG, ZHONG] }],
  },
  {
    text: "Your first draw was a flower, set aside and replaced as in Hong Kong. Every flower scores 4 points, and holding both your seat's flower and season doubles the score.",
    highlight: [SPRING],
    ring: MELD_ROW,
  },
  {
    text: {
      desktop: "The scoring overview lists every value. A hand scores at most the limit, 500 by default, and rare limit hands score it outright.",
      portrait: "The info button opens the scoring overview with every value. A hand scores at most the limit, 500 by default, and rare limit hands score it outright.",
    },
    ring: { desktop: ICON(2), portrait: INFO_BUTTON.portrait, landscape: INFO_BUTTON.landscape },
  },
  {
    text: "The last 16 tiles are the dead wall, used only for gang replacements, so this count stops 16 tiles early. A drawn hand pays nothing, and East keeps the deal.",
    ring: WALL_COUNT,
  },
  {
    text: "There is no minimum score: any complete hand wins. You are East, the dealer, so you start. Discard the North wind: tap it, or drag it onto the table.",
    highlight: [BEI],
    expect: { type: "discard", tile: BEI },
  },
  {
    text: "Bot 2 discarded a Red Dragon. Peng it: an exposed dragon peng scores 4 points and doubles your hand.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  {
    text: "Discard the 8 of characters.",
    highlight: [wan(8)],
    expect: { type: "discard", tile: wan(8) },
  },
  {
    text: "You are one tile from a complete hand, and only a 5 of characters finishes your pair. A single wait scores 2 points, and completing the pair 2 more.",
    highlight: [wan(5)],
  },
  {
    text: "A 5 of characters! Claim it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  {
    text: "You won! 40 points: 20 for going out, 12 for your pengs, 4 for the flower and 4 for the single wait and the pair. The Red Dragon doubles them to 80.",
    ring: ".win-score > ul:first-of-type",
  },
  {
    text: "The losing hands score too, with the multipliers for every hand; one suit and a few others count only for the winner. Bot 3's concealed Green Dragon peng scores 16. Tap a player to see their hand.",
    ring: ".classical-table",
  },
  {
    text: "Everyone pays the winner its score, then the losers pay each other the differences. Every payment with East is doubled, so as East you collect 160 from each player.",
    ring: ".classical-table",
  },
  { text: "That's the basics. Play a solo game, or head back to the menu.", target: ".win-card .win-actions", finish: true },
];

export const CLASSICAL_TUTORIAL: TutorialScript = {
  ruleset: "classical",
  config: {},
  createGame: createGameState,
  steps: STEPS,
};
