import { settleScore, type Settlement } from "./settlement.js";
import { CLASSICAL_RULES_VERSION, DEFAULT_CLASSICAL_LIMIT, SIMPLIFIED_WENZHOU_RULES, type ClassicalHand, type GameState, type HongKongSettings, type PlayerState, type Ruleset, type WenzhouHand, type WenzhouRules, type WinRecord } from "./state.js";
import { TILE_TYPE_COUNT, buildFullWall, parseTile, type TileId } from "./tiles.js";

export function makePlayer(concealed: Uint8Array): PlayerState {
  return { concealed, melds: [], discards: [], flowers: [] };
}

// Flowers first, so replacement draws from the tail are never flowers.
function testWall(): TileId[] {
  const wall = buildFullWall();
  const flowers = wall.splice(136);
  return [...flowers, ...wall];
}

export type Fixture = Partial<Omit<GameState, "ruleset" | "hongKong" | "wenzhou" | "mcrRulesVersion" | "classical" | "win">> & {
  ruleset?: Ruleset;
  hongKong?: Partial<HongKongSettings>;
  wenzhou?: Partial<WenzhouHand>;
  classical?: Partial<ClassicalHand>;
  win?: Partial<WinRecord> & Pick<WinRecord, "seat" | "type">;
};

export function makeState(concealed: Uint8Array[], { ruleset = "hongkong", hongKong, wenzhou, classical, win, ...table }: Fixture = {}): GameState {
  const base = {
    wall: testWall(),
    wallIndex: 0,
    replacementDraws: 0,
    gangStreak: 0,
    discards: 0,
    wallExhausted: false,
    players: concealed.map(makePlayer),
    dealer: 0 as const,
    prevalentWind: "dong" as const,
    current: 0 as const,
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
    win: win ? {
      tile: null,
      discarder: null,
      robbingGang: false,
      byGang: false,
      byDoubleGang: false,
      lastCatch: false,
      heavenly: false,
      earthly: false,
      flowerHand: false,
      eightImmortals: false,
      ...win,
    } : null,
    handNumber: 1,
    dealerTermsThisRound: 1,
    roundsCompleted: 0,
    dealerStreak: 1,
    scores: [0, 0, 0, 0],
    ...table,
  };
  switch (ruleset) {
    case "hongkong":
      return {
        ...base,
        ruleset,
        hongKong: { minFan: 0, useFlowers: true, noFlowersBonus: false, halfSpicy: false, consecutiveDealerBonus: false, fanCap: 8, ...hongKong },
      };
    case "wenzhou":
      return {
        ...base,
        ruleset,
        wenzhou: {
          jokerTile: parseTile("9o"),
          rules: SIMPLIFIED_WENZHOU_RULES,
          maidiActive: null,
          dingdiPending: [],
          dingdiSeats: [],
          sanBeiPoints: [0, 0, 0, 0],
          ...wenzhou,
        },
      };
    case "mcr":
      return { ...base, ruleset, mcrRulesVersion: "wmo-2014" };
    case "classical":
      return {
        ...base,
        ruleset,
        classical: { rulesVersion: CLASSICAL_RULES_VERSION, limit: DEFAULT_CLASSICAL_LIMIT, deadWallDraws: 0, dealerWins: 0, ...classical },
      };
  }
}

export function wz(state: GameState): WenzhouHand {
  if (state.ruleset !== "wenzhou") throw new Error("expected a Wenzhou state");
  return state.wenzhou;
}

export function withMinFan(state: GameState, minFan: number): GameState {
  if (state.ruleset !== "hongkong") throw new Error("expected a Hong Kong state");
  return { ...state, hongKong: { ...state.hongKong, minFan } };
}

export function withWenzhouRules(state: GameState, rules: WenzhouRules): GameState {
  if (state.ruleset !== "wenzhou") throw new Error("expected a Wenzhou state");
  return { ...state, wenzhou: { ...state.wenzhou, rules } };
}

export function empty(): Uint8Array {
  return new Uint8Array(TILE_TYPE_COUNT);
}


export function hongKongSettlement(state: GameState): Settlement | null {
  const settlement = settleScore(state);
  if (settlement && settlement.ruleset !== "hongkong") throw new Error("expected a Hong Kong settlement");
  return settlement;
}
