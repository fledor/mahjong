import { MCR_RULES_VERSION } from "./mcr-patterns.js";
import {
  CLASSICAL_DEAD_WALL_SIZE,
  CLASSICAL_RULES_VERSION,
  DEFAULT_CLASSICAL_LIMIT,
  SEATS,
  SIMPLIFIED_WENZHOU_RULES,
  emptyPlayers,
  type GameConfig,
  type GameState,
  type Ruleset,
} from "./state.js";
import { buildFullWall, FLOWER_COUNT, isFlower, type TileId } from "./tiles.js";
import { finishWin } from "./win.js";

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(wall: TileId[], seed?: number): void {
  const rng = seed === undefined ? Math.random : mulberry32(seed);
  for (let i = wall.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [wall[i], wall[j]] = [wall[j]!, wall[i]!];
  }
}

/* Concealed tiles dealt before the dealer's first draw: four melds and a pair, or five in Wenzhou. */
function dealSize(ruleset: Ruleset): number {
  return ruleset === "wenzhou" ? 16 : 13;
}

/* Wenzhou plays without flowers, MCR and classical always with them. */
function usesFlowers(config: GameConfig, ruleset: Ruleset): boolean {
  return ruleset === "hongkong" ? config.useFlowers ?? true : ruleset !== "wenzhou";
}

/* Deal a hand. Flowers dealt are set aside and replaced from the tail of the wall, in classical
 * from the end of the live wall; a Hong Kong seat dealt all eight wins at once. */
export function createGame(config: GameConfig = {}): GameState {
  const ruleset = config.ruleset ?? "hongkong";
  if (!["hongkong", "wenzhou", "mcr", "classical"].includes(ruleset)) throw new Error("Unsupported ruleset");
  const useFlowers = usesFlowers(config, ruleset);
  const wall = config.wall ? [...config.wall] : buildFullWall(useFlowers);
  if (!config.wall) shuffle(wall, config.seed);
  const players = emptyPlayers();
  const reserved = ruleset === "classical" ? CLASSICAL_DEAD_WALL_SIZE : 0;
  let head = 0;
  let replacements = 0;
  for (const seat of SEATS) {
    for (let dealt = 0; dealt < dealSize(ruleset); dealt++) {
      let tile = wall[head++]!;
      while (isFlower(tile)) {
        players[seat]!.flowers.push(tile);
        tile = wall[wall.length - 1 - reserved - replacements++]!;
      }
      players[seat]!.concealed[tile]!++;
    }
  }
  const dealer = config.dealer ?? 0;
  const table = {
    wall,
    wallIndex: head,
    replacementDraws: replacements,
    gangStreak: 0,
    discards: 0,
    wallExhausted: false,
    players,
    dealer,
    prevalentWind: config.prevalentWind ?? "dong",
    current: dealer,
    phase: "draw" as const,
    drewThisTurn: false,
    lastDiscard: null,
    lastDraw: null,
    drawProvenance: null,
    pendingFlower: null,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
    win: null,
    handNumber: config.handNumber ?? 1,
    dealerTermsThisRound: config.dealerTermsThisRound ?? 1,
    roundsCompleted: config.roundsCompleted ?? 0,
    dealerStreak: config.dealerStreak ?? 1,
    scores: config.scores ?? [0, 0, 0, 0],
  };
  switch (ruleset) {
    case "hongkong": {
      const game: GameState = {
        ...table,
        ruleset,
        hongKong: {
          minFan: config.minFan ?? 0,
          useFlowers,
          noFlowersBonus: config.noFlowersBonus ?? false,
          halfSpicy: config.halfSpicy ?? false,
          consecutiveDealerBonus: config.consecutiveDealerBonus ?? false,
          fanCap: config.fanCap ?? 10,
        },
      };
      const immortal = SEATS.find((seat) => players[seat]!.flowers.length === FLOWER_COUNT);
      return immortal === undefined ? game : finishWin(game, immortal, "zimo", null, { eightImmortals: true });
    }
    case "wenzhou": {
      const rules = { ...SIMPLIFIED_WENZHOU_RULES, ...config.wenzhouRules };
      return {
        ...table,
        phase: rules.maidiDingdi ? "maidi" : "draw",
        ruleset,
        wenzhou: {
          jokerTile: wall[wall.length - 1]!,
          rules,
          maidiActive: null,
          dingdiPending: [],
          dingdiSeats: [],
          sanBeiPoints: [0, 0, 0, 0],
        },
      };
    }
    case "mcr":
      return { ...table, ruleset, mcrRulesVersion: MCR_RULES_VERSION };
    case "classical":
      return {
        ...table,
        ruleset,
        classical: {
          rulesVersion: CLASSICAL_RULES_VERSION,
          limit: config.classicalLimit ?? DEFAULT_CLASSICAL_LIMIT,
          deadWallDraws: 0,
          dealerWins: config.dealerWins ?? 0,
        },
      };
  }
}
