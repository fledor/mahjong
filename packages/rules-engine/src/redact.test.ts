import { describe, expect, it } from "vitest";
import { buildFullWall, parseHand, parseTile, TILE_TYPE_COUNT } from "./tiles.js";
import { GameState, PlayerState } from "./game.js";
import { redactGameStateFor } from "./redact.js";

function makePlayer(concealed: Uint8Array): PlayerState {
  return { concealed, melds: [], discards: [], flowers: [] };
}

function makeState(concealed: Uint8Array[], opts: Partial<GameState> = {}): GameState {
  return {
    wall: buildFullWall(),
    wallIndex: 20,
    replacementDraws: 0,
    gangStreak: 0,
    discards: 0,
    wallExhausted: false,
    players: concealed.map(makePlayer),
    dealer: 0,
    prevalentWind: "dong",
    current: 0,
    phase: "discard",
    allowSelfDrawWin: false,
    lastDiscard: null,
    lastDraw: null,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
    winner: null,
    winnerType: null,
    winningTile: null,
    discarderSeat: null,
    robbingGang: false,
    winByGang: false,
    winByDoubleGang: false,
    heavenlyHand: false,
    earthlyHand: false,
    winByLastCatch: false,
    flowerHand: false,
    eightImmortals: false,
    roundNumber: 1,
    dealerTermsThisRound: 1,
    roundsCompleted: 0,
    dealerStreak: 1,
    dealerKongedBeforeFirstDiscard: false,
    scores: [0, 0, 0, 0],
    minFan: 0,
    noFlowersBonus: false,
    halfSpicy: false,
    consecutiveDealerBonus: false,
    fanCap: 8,
    ruleset: "hongkong",
    jokerTile: null,
    wenzhouRules: null,
    maidiActive: null,
    dingdiPending: [],
    dingdiSeats: [],
    sanBeiStreak: [0, 0, 0, 0],
    sanBeiTriggered: [false, false, false, false],
    ...opts,
  };
}

function empty(): Uint8Array {
  return new Uint8Array(TILE_TYPE_COUNT);
}

describe("redactGameStateFor", () => {
  it("keeps the viewer's own concealed tiles exactly as-is", () => {
    const own = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong");
    const state = makeState([own, empty(), empty(), empty()]);
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[0]!.concealed).toEqual(own);
  });

  it("hides opponents' real concealed tile identities but preserves the total count", () => {
    const bot1 = parseHand("2w 3w 4w 5t 6t 7t 8o 9o 9o dong dong nan nan");
    const bot2 = parseHand("5w 6w 7w 2t 3t 4t 1o 2o 3o xi xi bei bei");
    const state = makeState([empty(), bot1, bot2, empty()]);
    const redacted = redactGameStateFor(state, 0);

    for (const seat of [1, 2] as const) {
      const real = state.players[seat]!.concealed;
      const fake = redacted.players[seat]!.concealed;
      const realTotal = real.reduce((a, b) => a + b, 0);
      const fakeTotal = fake.reduce((a, b) => a + b, 0);
      expect(fakeTotal).toBe(realTotal);
      // No real tile identity survives: every non-placeholder slot is 0.
      for (let tile = 1; tile < TILE_TYPE_COUNT; tile++) {
        expect(fake[tile]).toBe(0);
      }
    }
  });

  it("replaces every wall tile value but preserves length and wallIndex", () => {
    const state = makeState([empty(), empty(), empty(), empty()], { wallIndex: 47 });
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.wall).toHaveLength(state.wall.length);
    expect(redacted.wallIndex).toBe(47);
    expect(redacted.wall.every((t) => t === 0)).toBe(true);
    // Sanity: the real wall (freshly built, shuffled or not) isn't already
    // all-zero, so this test would fail loudly if redaction did nothing.
    expect(state.wall.some((t) => t !== 0)).toBe(true);
  });

  it("only reveals lastDraw to the seat that's currently acting", () => {
    const w1 = parseTile("1w");
    const state = makeState([empty(), empty(), empty(), empty()], { current: 1, lastDraw: w1 });
    expect(redactGameStateFor(state, 1).lastDraw).toBe(w1);
    expect(redactGameStateFor(state, 0).lastDraw).toBeNull();
    expect(redactGameStateFor(state, 2).lastDraw).toBeNull();
  });

  it("keeps a seat's own open claim entry but drops every other seat's entirely — a real table's claim window is silent and simultaneous, not a visible 'now asking seat 2'", () => {
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "claim",
      openClaims: [
        { seat: 2, type: "hu" },
        { seat: 3, type: "chi" },
      ],
    });
    expect(redactGameStateFor(state, 2).openClaims).toEqual([{ seat: 2, type: "hu" }]);
    expect(redactGameStateFor(state, 3).openClaims).toEqual([{ seat: 3, type: "chi" }]);
    expect(redactGameStateFor(state, 0).openClaims).toEqual([]);
    expect(redactGameStateFor(state, 1).openClaims).toEqual([]);
  });

  it("only reveals a provisional claim to the seat that actually submitted it", () => {
    const meld = [parseTile("1w"), parseTile("1w"), parseTile("1w")];
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "claim",
      openClaims: [{ seat: 0, type: "hu" }],
      provisionalClaim: { seat: 3, type: "peng" },
      provisionalMeld: meld,
    });
    const own = redactGameStateFor(state, 3);
    expect(own.provisionalClaim).toEqual({ seat: 3, type: "peng" });
    expect(own.provisionalMeld).toEqual(meld);
    for (const viewer of [0, 1, 2] as const) {
      const redacted = redactGameStateFor(state, viewer);
      expect(redacted.provisionalClaim).toBeNull();
      expect(redacted.provisionalMeld).toBeNull();
    }
  });

  it("reveals every seat's real concealed tiles once the hand ends in a draw", () => {
    const bot1 = parseHand("2w 3w 4w 5t 6t 7t 8o 9o 9o dong dong nan nan");
    const bot2 = parseHand("5w 6w 7w 2t 3t 4t 1o 2o 3o xi xi bei bei");
    const state = makeState([empty(), bot1, bot2, empty()], { phase: "draw-game" });
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[1]!.concealed).toEqual(bot1);
    expect(redacted.players[2]!.concealed).toEqual(bot2);
  });

  it("reveals only the winner's real concealed tiles once the hand ends in a win", () => {
    const winnerHand = parseHand("2w 3w 4w 5t 6t 7t 8o 9o 9o dong dong nan nan");
    const otherHand = parseHand("5w 6w 7w 2t 3t 4t 1o 2o 3o xi xi bei bei");
    const state = makeState([empty(), winnerHand, otherHand, empty()], {
      phase: "won",
      winner: 1,
      winnerType: "hu",
    });
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[1]!.concealed).toEqual(winnerHand);
    // The non-winning seat's hand stays hidden — only the winning hand is shown at a real table.
    const fake = redacted.players[2]!.concealed;
    expect(fake.reduce((a, b) => a + b, 0)).toBe(otherHand.reduce((a, b) => a + b, 0));
    expect(fake).not.toEqual(otherHand);
  });

  it("leaves discards, melds, and flowers untouched for every seat", () => {
    const w1 = parseTile("1w");
    const player: PlayerState = {
      concealed: empty(),
      melds: [{ kind: "peng", tiles: [w1, w1, w1], exposed: true }],
      discards: [parseTile("2w")],
      flowers: [],
    };
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), player, makePlayer(empty()), makePlayer(empty())],
    });
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[1]!.melds).toEqual(player.melds);
    expect(redacted.players[1]!.discards).toEqual(player.discards);
  });
});
