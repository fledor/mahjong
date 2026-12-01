import { describe, expect, it } from "vitest";
import {
  CANONICAL_WENZHOU_RULES,
  SEATS,
  SIMPLIFIED_WENZHOU_RULES,
  applyAction,
  createGame,
  getLegalActions,
  nextHandConfig,
  settleScore,
  tilesRemaining,
  type Action,
  type GameConfig,
  type GameState,
  type Seat,
} from "./index.js";
import { redactGameStateFor } from "./redact.js";
import { COPIES_PER_TILE, FLOWER_COUNT, FLOWER_START, TILE_TYPE_COUNT } from "./tiles.js";

/* Seeded random play through legal actions, checking invariants after every action. Claims, gangs
 * and wins are favoured so rare paths are reached. */

const CONFIGS: Record<string, GameConfig> = {
  "Hong Kong without a minimum": { ruleset: "hongkong", minFan: 0 },
  "Hong Kong with a minimum": { ruleset: "hongkong", minFan: 3 },
  "Hong Kong without flowers": { ruleset: "hongkong", useFlowers: false },
  "simplified Wenzhou": { ruleset: "wenzhou", wenzhouRules: SIMPLIFIED_WENZHOU_RULES },
  "canonical Wenzhou": { ruleset: "wenzhou", wenzhouRules: CANONICAL_WENZHOU_RULES },
  "Wenzhou with joker promotion": {
    ruleset: "wenzhou",
    wenzhouRules: { ...CANONICAL_WENZHOU_RULES, allowWildcardGangUpgrade: true, noWildcardClaims: false },
  },
  MCR: { ruleset: "mcr" },
  classical: { ruleset: "classical" },
};
const SEEDS = 12;
const HANDS_PER_SEED = 3;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => (state = (state * 1103515245 + 12345) >>> 0) / 2 ** 32;
}

/* Every physical tile, wherever it is: wall, hands, melds, discards, flowers, or in transit. */
function physicalTileCounts(state: GameState): number[] {
  const counts = new Array<number>(FLOWER_START + FLOWER_COUNT).fill(0);
  const reserved = state.ruleset === "classical" ? 16 : state.ruleset !== "wenzhou" ? 0 : state.wenzhou.rules.deadWall ? 16 : 1;
  const wallEnd = state.wall.length - reserved - state.replacementDraws;
  const reserveEnd = state.wall.length - (state.ruleset === "classical" ? state.classical.deadWallDraws : 0);
  for (const tile of [...state.wall.slice(state.wallIndex, wallEnd), ...state.wall.slice(state.wall.length - reserved, reserveEnd)]) counts[tile]!++;
  for (const player of state.players) {
    player.concealed.forEach((n, tile) => (counts[tile]! += n));
    for (const tile of [...player.melds.flatMap((m) => m.tiles), ...player.discards, ...player.flowers]) counts[tile]!++;
  }
  if (state.pendingFlower !== null) counts[state.pendingFlower]!++;
  if (state.pendingGang) counts[state.pendingGang.addedTile]!++;
  if (state.win?.robbingGang) counts[state.win.tile!]!++;
  return counts;
}

function handSize(state: GameState, seat: Seat): number {
  const player = state.players[seat]!;
  return player.concealed.reduce((a, b) => a + b, 0) + 3 * player.melds.length;
}

function violations(before: GameState, action: Action, state: GameState): string[] {
  const problems: string[] = [];
  const counts = physicalTileCounts(state);
  if (counts.reduce((a, b) => a + b, 0) !== state.wall.length) problems.push("tile total changed");
  if (counts.slice(0, TILE_TYPE_COUNT).some((n) => n !== COPIES_PER_TILE)) problems.push("tile identity count changed");
  if (state.players.some((p) => p.concealed.some((n) => n > COPIES_PER_TILE))) problems.push("concealed count out of range");
  if (tilesRemaining(state) < 0) problems.push("negative tiles remaining");
  const dealt = state.ruleset === "wenzhou" ? 16 : 13;
  if (state.phase === "discard" && handSize(state, state.current) !== dealt + 1) problems.push("wrong hand size in discard phase");
  if (state.phase === "draw" && SEATS.some((seat) => handSize(state, seat) !== dealt)) problems.push("wrong hand size in draw phase");
  for (const viewer of SEATS) {
    const view = redactGameStateFor(state, viewer);
    for (const seat of SEATS) {
      if (seat === viewer || state.phase === "draw-game" || state.win?.seat === seat) continue;
      if (state.ruleset === "classical" && state.phase === "won") continue;
      if (view.players[seat]!.concealed.some((n, tile) => tile > 0 && n > 0)) problems.push("redaction leaks a concealed hand");
    }
    if (view.lastDraw !== null && viewer !== state.current) problems.push("redaction leaks the last draw");
  }
  return problems.map((problem) => `${problem} after ${JSON.stringify(action)} from ${before.phase}`);
}

function playMatch(config: GameConfig, seed: number): string[] {
  const rand = random(seed);
  const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)]!;
  const problems: string[] = [];
  let handConfig: GameConfig = { ...config, seed };
  for (let hand = 0; hand < HANDS_PER_SEED; hand++) {
    let state = createGame(handConfig);
    while (state.phase !== "won" && state.phase !== "draw-game") {
      const options = SEATS.flatMap((seat) => getLegalActions(state, seat).map((action) => ({ seat, action })));
      if (options.length === 0) return [...problems, `no legal action in ${state.phase}`];
      const active = options.filter(({ action }) => action.type !== "pass" && action.type !== "discard");
      const { seat, action } = active.length > 0 && rand() < 0.5 ? pick(active) : pick(options);
      const next = applyAction(state, seat, action);
      problems.push(...violations(state, action, next));
      state = next;
    }
    const settlement = settleScore(state);
    if (state.win && state.ruleset !== "wenzhou" && !settlement) problems.push("a win without a settlement");
    if (settlement && settlement.deltas.reduce((a, b) => a + b, 0) !== 0) problems.push("settlement is not zero-sum");
    handConfig = nextHandConfig(state, seed * 7 + hand);
    const zeroSum = state.ruleset !== "wenzhou" || state.wenzhou.rules.scoringTiers;
    if (zeroSum && handConfig.scores!.reduce((a, b) => a + b, 0) !== 0) problems.push("scores are not zero-sum");
  }
  return problems.map((problem) => `seed ${seed}: ${problem}`);
}

describe("random legal play", () => {
  for (const [name, config] of Object.entries(CONFIGS)) {
    it(`keeps tiles, hands, scores and redaction consistent in ${name}`, () => {
      const problems = Array.from({ length: SEEDS }, (_, i) => playMatch(config, i + 1)).flat();
      expect([...new Set(problems)]).toEqual([]);
    });
  }
});
