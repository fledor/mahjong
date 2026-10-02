import { describe, expect, it } from "vitest";
import { TILE_TYPE_COUNT, parseHand, parseTile } from "./tiles.js";
import type { GameState, PlayerState } from "./index.js";
import { empty, makePlayer, makeState, type Fixture } from "./test-fixtures.js";
import { redactGameStateFor } from "./redact.js";

function discardState(concealed: Uint8Array[], opts: Fixture = {}): GameState {
  return makeState(concealed, { phase: "discard", wallIndex: 20, ...opts });
}

describe("redactGameStateFor", () => {
  it("keeps the viewer's own concealed tiles exactly as-is", () => {
    const own = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong");
    const state = discardState([own, empty(), empty(), empty()]);
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[0]!.concealed).toEqual(own);
  });

  it("hides opponents' real concealed tile identities but preserves the total count", () => {
    // No real hand holds 1w, the placeholder index, so any leak shows elsewhere.
    const bot1 = parseHand("2w 3w 4w 5t 6t 7t 8o 9o 9o dong dong nan nan");
    const bot2 = parseHand("5w 6w 7w 2t 3t 4t 1o 2o 3o xi xi bei bei");
    const state = discardState([empty(), bot1, bot2, empty()]);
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

  it("shows another player's concealed gang as the table sees it", () => {
    const fa = parseTile("fa");
    const joker = parseTile("5t");
    const gang = (tiles: number[]) => ({ kind: "gang" as const, tiles, exposed: false });
    const hongKong = discardState([empty(), empty(), empty(), empty()]);
    hongKong.players[1]!.melds = [gang([fa, fa, fa, fa])];
    expect(redactGameStateFor(hongKong, 0).players[1]!.melds[0]).toEqual(gang([fa, fa, fa, fa]));

    // Wenzhou shows only the two face-up tiles, so jokers among the face-down pair stay hidden.
    const wenzhou = discardState([empty(), empty(), empty(), empty()], { ruleset: "wenzhou", wenzhou: { jokerTile: joker } });
    wenzhou.players[1]!.melds = [gang([fa, fa, joker, joker])];
    expect(redactGameStateFor(wenzhou, 0).players[1]!.melds[0]).toEqual(gang([fa, fa]));
    expect(redactGameStateFor(wenzhou, 1).players[1]!.melds[0]).toEqual(gang([fa, fa, joker, joker]));
  });

  it("replaces every wall tile value but preserves length and wallIndex", () => {
    const state = discardState([empty(), empty(), empty(), empty()], { wallIndex: 47 });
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
    const state = discardState([empty(), empty(), empty(), empty()], { current: 1, lastDraw: w1 });
    expect(redactGameStateFor(state, 1).lastDraw).toBe(w1);
    expect(redactGameStateFor(state, 0).lastDraw).toBeNull();
    expect(redactGameStateFor(state, 2).lastDraw).toBeNull();
  });

  it("keeps a seat's own open claim entry but drops every other seat's entirely — a real table's claim window is silent and simultaneous, not a visible 'now asking seat 2'", () => {
    const state = discardState([empty(), empty(), empty(), empty()], {
      phase: "claim",
      openClaims: [
        { seat: 2, type: "hu" },
        { seat: 3, type: "chi" },
      ],
    });
    expect(redactGameStateFor(state, 2).openClaims).toEqual([{ seat: 2, type: "hu" }]);
    expect(redactGameStateFor(state, 3).openClaims).toEqual([{ seat: 3, type: "chi" }]);
    // Seats without a claim see none, not even how many others have one.
    expect(redactGameStateFor(state, 0).openClaims).toEqual([]);
    expect(redactGameStateFor(state, 1).openClaims).toEqual([]);
  });

  it("only reveals a provisional claim to the seat that actually submitted it", () => {
    const meld = [parseTile("1w"), parseTile("1w"), parseTile("1w")];
    const state = discardState([empty(), empty(), empty(), empty()], {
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
    const state = discardState([empty(), bot1, bot2, empty()], { phase: "draw-game" });
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[1]!.concealed).toEqual(bot1);
    expect(redacted.players[2]!.concealed).toEqual(bot2);
  });

  it("reveals only the winner's real concealed tiles once the hand ends in a win", () => {
    const winnerHand = parseHand("2w 3w 4w 5t 6t 7t 8o 9o 9o dong dong nan nan");
    const otherHand = parseHand("5w 6w 7w 2t 3t 4t 1o 2o 3o xi xi bei bei");
    const state = discardState([empty(), winnerHand, otherHand, empty()], {
      phase: "won",
      win: { seat: 1, type: "hu" },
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
    const state = discardState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), player, makePlayer(empty()), makePlayer(empty())],
    });
    const redacted = redactGameStateFor(state, 0);
    expect(redacted.players[1]!.melds).toEqual(player.melds);
    expect(redacted.players[1]!.discards).toEqual(player.discards);
  });
});
