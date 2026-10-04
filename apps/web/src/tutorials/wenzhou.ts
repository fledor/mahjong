import { applyAction, buildFullWall, createGame, type GameState, type TileId } from "@mahjong/rules-engine";
import { CLAIM_BOX, HAND_ROW, INFO_BUTTON, type TutorialScript, type TutorialStep } from "../tutorial";

const wan = (rank: number): TileId => rank - 1;
const tiao = (rank: number): TileId => 8 + rank;
const tong = (rank: number): TileId => 17 + rank;
const XI = 29;
const BEI = 30;
const ZHONG = 31;
const FA = 32;
const BAI = 33;
// The wall's last tile is the joker indicator, so the player's copy is one of the three left in play.
const JOKER = tiao(5);

// Final hand: 2-3-4 of characters, 3-4-5 of dots, 7-8 of characters with the joker, 4-bai-6 of bamboo
// (Caishen as the joker's 5), a peng of Red Dragons and a pair of West winds.
const HAND: TileId[] = [wan(2), wan(3), wan(4), tong(3), tong(4), wan(7), wan(8), JOKER, tiao(4), tiao(6), ZHONG, ZHONG, XI, XI, BEI, FA];
// Head draws in turn order: the player's Caishen, then each bot discards the tile it draws.
const DRAWS: TileId[] = [BAI, ZHONG, tong(5)];

function tutorialWall(): TileId[] {
  const pool = buildFullWall(false);
  for (const tile of [...HAND, ...DRAWS, JOKER]) pool.splice(pool.indexOf(tile), 1);
  const botHands = pool.splice(0, 48);
  return [...HAND, ...botHands, ...DRAWS, ...pool, JOKER];
}

function createGameState(): GameState {
  const game = createGame({ wall: tutorialWall(), ruleset: "wenzhou" });
  return applyAction(game, 0, { type: "draw" });
}

const JOKER_BOX = { desktop: ".joker-box", portrait: ".portrait-joker-badge", landscape: ".ml-header-joker" };

const STEPS: TutorialStep[] = [
  { text: "Welcome back. Wenzhou uses the melds, claims and turn order you know from Hong Kong. A few rules differ. Let's play a hand." },
  { text: "You hold 16 tiles instead of 13. A winning hand is five melds and a pair: 17 tiles.", ring: HAND_ROW },
  { text: "There are no flowers, and no minimum score: any complete hand wins." },
  {
    text: "Before the deal, the last tile of the wall is turned face up. Its identity is the joker for this hand: the 5 of bamboo. That tile stays out of play.",
    ring: JOKER_BOX,
    placement: "aside",
  },
  {
    text: "Jokers are wild: a tile with the joker's identity can stand in for any tile. You hold one. Only the 5 of bamboo counts, not other 5s.",
    highlight: [JOKER],
  },
  {
    text: "Your 7-8 of characters and the joker make a chi, with the joker as a 6 or a 9. A joker can also complete a peng or the pair.",
    highlight: [wan(7), wan(8), JOKER],
    example: [{ label: "Chi", tiles: [wan(7), wan(8), JOKER] }, { label: "Peng", tiles: [XI, XI, JOKER] }],
  },
  {
    text: "You drew the White Dragon, called Caishen. It is wild too, but only as the joker's identity, here the 5 of bamboo. With your 4 and 6 of bamboo it makes a chi.",
    highlight: [BAI, tiao(4), tiao(6)],
    example: [{ label: "Chi", tiles: [tiao(4), BAI, tiao(6)] }],
  },
  { text: "You can hold several jokers, and a discarded joker can be claimed like any other tile." },
  { text: "The info button has a Joker topic and the full rules.", ring: INFO_BUTTON },
  {
    text: "You are East, the dealer, so you start. Discard the North wind: tap it, or drag it onto the table.",
    highlight: [BEI],
    expect: { type: "discard", tile: BEI },
  },
  {
    text: "Bot 2 discarded a Red Dragon. Peng it with your two. Your joker could also turn it into a gang, but you need the joker for your chi.",
    ring: CLAIM_BOX,
    expect: { type: "claim", meld: [ZHONG, ZHONG, ZHONG] },
  },
  {
    text: "Discard the Green Dragon.",
    highlight: [FA],
    expect: { type: "discard", tile: FA },
  },
  {
    text: "You are one tile from a complete hand. A 2 or 5 of dots finishes your dots, and the joker also lets a 6 or 9 of characters work.",
    highlight: [tong(3), tong(4)],
  },
  {
    text: "A 5 of dots! Any discard that completes your hand wins. Claim it.",
    ring: CLAIM_BOX,
    expect: { type: "claim" },
  },
  { text: "You won! The joker and Caishen filled the gaps.", ring: ".win-hand" },
  {
    text: "In this setup every win simply counts toward the table's tally. Settings add scoring tiers, joker bounties and more.",
    ring: ".win-card .win-score",
  },
  { text: "That's the basics. Play a solo game, or head back to the menu.", target: ".win-card .win-actions", finish: true },
];

export const WENZHOU_TUTORIAL: TutorialScript = {
  ruleset: "wenzhou",
  config: {},
  createGame: createGameState,
  steps: STEPS,
};
