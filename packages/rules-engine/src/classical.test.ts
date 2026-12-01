import { describe, expect, it } from "vitest";
import { applyAction, createGame, getLegalActions } from "./index.js";
import { CLASSICAL_DEAD_WALL_SIZE, type GameState, type PlayerState } from "./state.js";
import { empty, makeState, type Fixture } from "./test-fixtures.js";
import { FLOWER_START, buildFullWall, isFlower, parseHand, parseTile, type TileId } from "./tiles.js";
import { canReplaceGang, tilesRemaining } from "./wall.js";

const player = (hand: string, melds: PlayerState["melds"] = []): PlayerState => ({ concealed: parseHand(hand), melds, discards: [], flowers: [] });
const idle = (): PlayerState => ({ concealed: empty(), melds: [], discards: [], flowers: [] });

function classical(players: PlayerState[], opts: Fixture = {}): GameState {
  return makeState([empty(), empty(), empty(), empty()], { ruleset: "classical", players, ...opts });
}

const w1 = parseTile("1w");
const konger = () => player("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 2t 3t 4t 5t");
const declareGang = (state: GameState) => applyAction(state, 0, { type: "gang", tile: w1, added: false });
const ready = (players: PlayerState[], opts: Fixture = {}) => classical(players, { phase: "discard", drewThisTurn: true, current: 0, ...opts });

function suitedAndHonors(): TileId[] {
  return buildFullWall().filter((t) => !isFlower(t));
}

function deadWall(state: GameState): TileId[] {
  return state.wall.slice(state.wall.length - CLASSICAL_DEAD_WALL_SIZE);
}

describe("classical wall", () => {
  it("deals 13 tiles from 144 and leaves the dead wall untouched", () => {
    const game = createGame({ ruleset: "classical", seed: 3 });
    expect(game.wall).toHaveLength(144);
    expect(game.players.every((p) => p.concealed.reduce((a, b) => a + b, 0) === 13)).toBe(true);
    expect(game.ruleset === "classical" && game.classical).toMatchObject({ rulesVersion: "dmjl-2005", limit: 500, deadWallDraws: 0 });
    expect(tilesRemaining(game)).toBe(144 - CLASSICAL_DEAD_WALL_SIZE - 52 - game.replacementDraws);
  });

  it("replaces a dealt flower from the end of the live wall", () => {
    // One flower at the head; the other seven at the very end, inside the dead wall.
    const wall = [FLOWER_START, ...suitedAndHonors(), ...Array.from({ length: 7 }, (_, i) => FLOWER_START + 1 + i)];
    const game = createGame({ ruleset: "classical", wall });
    expect(game.players[0]!.flowers).toEqual([FLOWER_START]);
    expect(game.replacementDraws).toBe(1);
    expect(game.players[0]!.concealed[wall[wall.length - 1 - CLASSICAL_DEAD_WALL_SIZE]!]).toBeGreaterThan(0);
    expect(game.ruleset === "classical" && game.classical.deadWallDraws).toBe(0);
  });

  it("ends the hand when the live wall is empty, before any dead-wall tile is drawn", () => {
    let state = createGame({ ruleset: "classical", seed: 11 });
    const dead = deadWall(state);
    while (state.phase !== "draw-game" && state.phase !== "won") {
      const seat = state.phase === "claim" ? state.openClaims[0]!.seat : state.current;
      const legal = getLegalActions(state, seat);
      const action = legal.find((a) => a.type === "pass" || a.type === "draw") ?? legal.find((a) => a.type === "discard")!;
      state = applyAction(state, seat, action);
      expect(tilesRemaining(state)).toBeGreaterThanOrEqual(0);
    }
    expect(state.phase).toBe("draw-game");
    expect(state.wallIndex + state.replacementDraws).toBe(144 - CLASSICAL_DEAD_WALL_SIZE);
    expect(deadWall(state)).toEqual(dead);
  });
});

describe("classical gangs", () => {
  it("takes a gang replacement from the end of the dead wall", () => {
    const state = ready([konger(), idle(), idle(), idle()]);
    const after = declareGang(state);
    expect(after.ruleset === "classical" && after.classical.deadWallDraws).toBe(1);
    expect(after.replacementDraws).toBe(0);
    expect(after.lastDraw).toBe(state.wall[state.wall.length - 1]);
    expect(after).toMatchObject({ drawProvenance: "gang", gangStreak: 1, phase: "discard" });
  });

  it("refuses a gang once the dead wall is used up", () => {
    const state = ready([konger(), idle(), idle(), idle()], { classical: { deadWallDraws: CLASSICAL_DEAD_WALL_SIZE } });
    expect(canReplaceGang(state)).toBe(false);
    expect(getLegalActions(state, 0).some((a) => a.type === "gang")).toBe(false);
  });

  it("refuses a gang once the live wall is empty", () => {
    const state = ready([konger(), idle(), idle(), idle()], { wallIndex: 144 - CLASSICAL_DEAD_WALL_SIZE });
    expect(tilesRemaining(state)).toBe(0);
    expect(getLegalActions(state, 0).some((a) => a.type === "gang")).toBe(false);
  });

  it("treats a replacement after a flower as a live-wall tile but keeps the gang streak", () => {
    // Seven flowers at the head, skipped by the wall index; the eighth is the first dead-wall tile.
    const flower = FLOWER_START + 7;
    const custom = [...Array.from({ length: 7 }, (_, i) => FLOWER_START + i), ...suitedAndHonors(), flower];
    const state = ready([konger(), idle(), idle(), idle()], { wall: custom, wallIndex: 7 });
    const after = declareGang(state);
    expect(after.players[0]!.flowers).toEqual([flower]);
    expect(after.ruleset === "classical" && after.classical.deadWallDraws).toBe(1);
    expect(after.replacementDraws).toBe(1);
    expect(after.lastDraw).toBe(custom[143 - CLASSICAL_DEAD_WALL_SIZE]);
    expect(after).toMatchObject({ drawProvenance: "flower", gangStreak: 1 });
  });
});

describe("classical robbing the gang", () => {
  it("lets any winning hand rob an added gang", () => {
    const w9 = parseTile("9w");
    const robber = player("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w");
    const promoter = player("9w 2w 3w 4w 5w 6w 7w 1w 2w 3w 4w 5w 6w", [{ kind: "peng", tiles: [w9, w9, w9], exposed: true }]);
    const after = applyAction(ready([promoter, robber, idle(), idle()]), 0, { type: "gang", tile: w9, added: true });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);
    const won = applyAction(after, 1, { type: "claim", meld: [w9, w9, w9] });
    expect(won.win).toMatchObject({ seat: 1, robbingGang: true });
  });

  it("lets only Thirteen Orphans rob a concealed gang", () => {
    const orphans = player("9w 1t 9t 1o 9o dong nan xi bei zhong fa bai bai");
    const robbed = declareGang(ready([konger(), orphans, idle(), idle()]));
    expect(robbed.phase).toBe("claim");
    expect(applyAction(robbed, 1, getLegalActions(robbed, 1).find((a) => a.type === "claim")!).win).toMatchObject({ seat: 1, robbingGang: true });

    const ordinary = player("1w 1w 2t 3t 4t 5o 6o 7o 2o 3o 4o 9t 9t");
    const kept = declareGang(ready([konger(), ordinary, idle(), idle()]));
    expect(kept.phase).toBe("discard");
    expect(kept.players[0]!.melds).toHaveLength(1);
  });
});
