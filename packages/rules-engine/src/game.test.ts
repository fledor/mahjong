import { describe, expect, it } from "vitest";
import { parseHand, parseTile, buildFullWall, TILE_TYPE_COUNT, type TileId } from "./tiles.js";
import { empty, hongKongSettlement, makePlayer, makeState, withMinFan, withWenzhouRules, wz, type Fixture } from "./test-fixtures.js";
import {
  Action,
  CANONICAL_WENZHOU_RULES,
  GameState,
  HongKongSettings,
  MeldedSet,
  PlayerState,
  Ruleset,
  SIMPLIFIED_WENZHOU_RULES,
  Seat,
  WENZHOU_DEAD_WALL_SIZE,
  WenzhouHand,
  WenzhouRules,
  WinRecord,
  applyAction,
  hasHongKongWinShape,
  createGame,
  bestReachableWait,
  currentZimoWenzhouTier,
  lockedInMcrPoints,
  wenzhouSettlement,
  currentHandFan,
  currentWaits,
  fanToPoints,
  fullHandCounts,
  getLegalActions,
  nextHandConfig,
  possibleChis,
  scoreWinner,
  tilesRemaining,
  waitsAfterDiscard,
} from "./index.js";

/* The simplified baseline with exactly one canonical Wenzhou flag flipped
 * on — isolates each rule's own test from every other one. */
function withRule(flag: keyof Omit<WenzhouRules, "simplified">): WenzhouRules {
  return { ...SIMPLIFIED_WENZHOU_RULES, [flag]: true };
}

describe("createGame", () => {
  it("deals 13 concealed tiles to each of four players", () => {
    const game = createGame({ seed: 1234 });
    for (const player of game.players) {
      const total = fullHandCounts(player).reduce((a, b) => a + b, 0);
      expect(total).toBe(13);
    }
  });

  it("starts on the dealer (seat 0) in draw phase", () => {
    const game = createGame({ seed: 1234 });
    expect(game.current).toBe(0);
    expect(game.phase).toBe("draw");
    // Flowers dealt are replaced from the tail, so the head has dealt exactly 52 tiles.
    expect(game.wallIndex).toBe(52);
    expect(tilesRemaining(game)).toBe(144 - 52 - game.replacementDraws);
  });

  it("is deterministic given a seed", () => {
    const a = createGame({ seed: 7 });
    const b = createGame({ seed: 7 });
    expect(a.wall).toEqual(b.wall);
  });

  it("deals a preset wall in order without shuffling", () => {
    const wall = buildFullWall();
    const game = createGame({ wall });
    expect(game.wall).toEqual(wall);
    expect(game.wall).not.toBe(wall);
    expect(game.players[0]!.concealed[0]).toBe(4);
    expect(game.players[0]!.concealed[3]).toBe(1);
  });
});

describe("draw / discard cycle", () => {
  it("draw moves the current player to discard phase with 14 tiles", () => {
    const game = createGame({ seed: 1 });
    const after = applyAction(game, 0, { type: "draw" });
    expect(after.phase).toBe("discard");
    expect(after.drewThisTurn).toBe(true);
    expect(after.lastDraw).not.toBeNull();
    const total = fullHandCounts(after.players[0]!).reduce((a, b) => a + b, 0);
    expect(total).toBe(14);
  });

  it("discard advances to the next seat in draw phase", () => {
    const game = makeState([parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1t 2t 3t dong"), empty(), empty(), empty()]);
    const drawn = applyAction(game, 0, { type: "draw" });
    const tile = parseTile("dong");
    const after = applyAction(drawn, 0, { type: "discard", tile });
    expect(after.phase).toBe("draw");
    expect(after.current).toBe(1);
    expect(after.lastDiscard).toEqual({ seat: 0, tile });
    expect(after.players[0]!.discards).toEqual([tile]);
  });

  it("drawing an empty wall ends in a draw game", () => {
    const game = makeState([empty(), empty(), empty(), empty()], {
      phase: "draw",
      wallIndex: 144,
    });
    const after = applyAction(game, 0, { type: "draw" });
    expect(after.phase).toBe("draw-game");
  });
});

describe("peng", () => {
  it("offers a peng to a player holding two of the discarded tile", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, nan, empty(), empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.phase).toBe("claim");
    expect(after.openClaims).toEqual([{ seat: 1, type: "peng" }]);

    const claimAction = getLegalActions(after, 1).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [five, five, five] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.current).toBe(1);
    expect(claimed.phase).toBe("discard");
    expect(claimed.players[1]!.melds).toMatchObject([
      { kind: "peng", tiles: [five, five, five], exposed: true },
    ]);
    expect(claimed.players[1]!.concealed[five]).toBe(0);
    expect(claimed.players[0]!.discards).toEqual([]);
  });
});

describe("chi", () => {
  it("offers a chi to the next seat with all possible chis", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("3w 4w 6w 7w 2t 3t 4t 5t 6t 7t 8t 9t 1o");
    const state = makeState([discarder, nan, empty(), empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.openClaims).toEqual([{ seat: 1, type: "chi" }]);

    const claimActions = getLegalActions(after, 1).filter((a) => a.type === "claim");
    expect(claimActions).toHaveLength(3);
    const melds = claimActions.map((a) => (a as Extract<Action, { type: "claim" }>).meld);
    expect(melds).toContainEqual([parseTile("3w"), parseTile("4w"), five]);
    expect(melds).toContainEqual([parseTile("4w"), five, parseTile("6w")]);
    expect(melds).toContainEqual([five, parseTile("6w"), parseTile("7w")]);

    const claimed = applyAction(after, 1, {
      type: "claim",
      meld: [parseTile("3w"), parseTile("4w"), five],
    });
    expect(claimed.players[1]!.melds).toMatchObject([
      { kind: "chi", tiles: [parseTile("3w"), parseTile("4w"), five], exposed: true },
    ]);
  });

  it("does not chi off an honor tile", () => {
    expect(possibleChis(parseHand("dong dong dong"), parseTile("dong"))).toEqual([]);
  });
});

describe("hu", () => {
  it("wins a player whose hand completes on the discarded tile", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 9w 9w");
    const nan = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w");
    const state = makeState([discarder, nan, empty(), empty()], {
      phase: "discard",
      current: 0,
      discards: 4,
    });
    const nine = parseTile("9w");
    expect(hasHongKongWinShape(state.players[1]!, nine)).toBe(true);

    const after = applyAction(state, 0, { type: "discard", tile: nine });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const claimed = applyAction(after, 1, { type: "claim", meld: [nine, nine, nine] });
    expect(claimed.phase).toBe("won");
    expect(claimed.win?.seat).toBe(1);
    expect(claimed.win?.type).toBe("hu");
    expect(claimed.win?.tile).toBe(nine);

    const score = scoreWinner(claimed);
    expect(score).not.toBeNull();
    expect(score!.entries.map((e) => e.name)).toContain("All One Suit");
  });

  it("rejects a win that only completes by re-splitting an already-exposed meld", () => {
    // Exposed peng of 5w is a fixed triplet: it can't lend one tile to a
    // 4w-5w-6w chi while treating the other two as the pair. Without
    // borrowing from it, 4w and 6w are stranded (the only 5w's are locked
    // in the peng) and the rest of the hand can't complete a standard shape.
    const w5 = parseTile("5w");
    const player: PlayerState = {
      concealed: parseHand("4w 1t 2t 3t 7t 8t 9t 1o 2o 3o"),
      melds: [{ kind: "peng", tiles: [w5, w5, w5], exposed: true }],
      discards: [],
      flowers: [],
    };
    expect(hasHongKongWinShape(player, parseTile("6w"))).toBe(false);
  });
});

describe("claim priority", () => {
  it("prefers hu over peng and chi", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 5w");
    const xi = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, nan, xi, empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    expect(hasHongKongWinShape(state.players[1]!, five)).toBe(true);
    expect(state.players[2]!.concealed[five]).toBe(2);

    const after = applyAction(state, 0, { type: "discard", tile: five });
    // Both stay open; hu outranks peng.
    expect(after.openClaims).toEqual([
      { seat: 1, type: "hu" },
      { seat: 2, type: "peng" },
    ]);
  });

  it("prefers peng over chi regardless of seat distance", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("3w 4w 6w 7w 2t 3t 4t 5t 6t 7t 8t 9t 1o");
    const xi = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, nan, xi, empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    // Peng (seat 2) is listed ahead of chi (seat 1) despite being the
    // farther seat — tier beats proximity across different claim types.
    expect(after.openClaims).toEqual([
      { seat: 2, type: "peng" },
      { seat: 1, type: "chi" },
    ]);
  });

  it("breaks ties between equal claims by nearest seat", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const xi = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, nan, xi, empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.openClaims).toEqual([
      { seat: 1, type: "peng" },
      { seat: 2, type: "peng" },
    ]);

    // Passing falls through to the next equal claim.
    const afterPass = applyAction(after, 1, { type: "pass" });
    expect(afterPass.openClaims).toEqual([{ seat: 2, type: "peng" }]);
    const claimAction = getLegalActions(afterPass, 2).find((a) => a.type === "claim")!;
    const claimed = applyAction(afterPass, 2, claimAction);
    expect(claimed.players[2]!.melds).toMatchObject([
      { kind: "peng", tiles: [five, five, five], exposed: true },
    ]);
  });
});

describe("zimo", () => {
  it("offers a self-draw win when the drawn hand is complete", () => {
    const winning = parseHand(
      "1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w",
    );
    const state = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      lastDraw: parseTile("9w"),
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(true);

    const after = applyAction(state, 0, { type: "zimo" });
    expect(after.phase).toBe("won");
    expect(after.win?.seat).toBe(0);
    expect(after.win?.type).toBe("zimo");
  });

  it("does not offer zimo after a claim (must discard instead)", () => {
    const full = parseHand(
      "1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w",
    );
    const state = makeState([full, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: false,
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(false);
    expect(actions.every((a) => a.type === "discard")).toBe(true);
  });
});

describe("gang", () => {
  function emptyPlayer(): PlayerState {
    return { concealed: empty(), melds: [], discards: [], flowers: [] };
  }

  function withPlayers(players: PlayerState[], opts: Fixture = {}): GameState {
    return makeState([empty(), empty(), empty(), empty()], { players, ...opts });
  }

  it("declares a concealed gang and draws a replacement", () => {
    const w1 = parseTile("1w");
    const p0: PlayerState = {
      concealed: parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([p0, emptyPlayer(), emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && !a.added)!;
    expect(gang).toEqual({ type: "gang", tile: w1, added: false });

    const after = applyAction(state, 0, gang);
    expect(after.players[0]!.melds).toMatchObject([
      { kind: "gang", tiles: [w1, w1, w1, w1], exposed: false },
    ]);
    expect(after.players[0]!.concealed[w1]).toBe(0);
    expect(after.replacementDraws).toBe(1);
    expect(after.gangStreak).toBe(1);
    expect(after.phase).toBe("discard");
    expect(after.drewThisTurn).toBe(true);
  });

  it("adds a fourth tile to an exposed peng (small gang)", () => {
    const w9 = parseTile("9w");
    const p0: PlayerState = {
      concealed: parseHand("9w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w"),
      melds: [{ kind: "peng", tiles: [w9, w9, w9], exposed: true }],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([p0, emptyPlayer(), emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      drewThisTurn: true,
      current: 0,
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    expect(gang).toEqual({ type: "gang", tile: w9, added: true });

    const after = applyAction(state, 0, gang);
    expect(after.players[0]!.melds).toMatchObject([
      { kind: "gang", tiles: [w9, w9, w9, w9], exposed: true },
    ]);
    expect(after.gangStreak).toBe(1);
    expect(after.phase).toBe("discard");
  });

  it("lets an opponent rob an added gang", () => {
    const w9 = parseTile("9w");
    // Winner needs 9w as the pair: three pengs + 9w9w.
    const robber: PlayerState = {
      concealed: parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const konger: PlayerState = {
      concealed: parseHand("9w 2w 3w 4w 5w 6w 7w 1w 2w 3w 4w 5w 6w"),
      melds: [{ kind: "peng", tiles: [w9, w9, w9], exposed: true }],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([konger, robber, emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      drewThisTurn: true,
      current: 0,
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    const after = applyAction(state, 0, gang);

    expect(after.phase).toBe("claim");
    expect(after.pendingGang).toEqual({ seat: 0, tile: w9, addedTile: w9, concealed: false });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(after, 1, { type: "claim", meld: [w9, w9, w9] });
    expect(won.phase).toBe("won");
    expect(won.win?.seat).toBe(1);
    expect(won.win?.robbingGang).toBe(true);

    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Robbing the Gang");
  });

  describe("robbing a concealed gang", () => {
    const w1 = parseTile("1w");
    const orphans = (): PlayerState => ({
      concealed: parseHand("9w 1t 9t 1o 9o dong nan xi bei zhong fa bai bai"), melds: [], discards: [], flowers: [],
    });
    const konger = (): PlayerState => ({
      concealed: parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 2t 3t 4t 5t"), melds: [], discards: [], flowers: [],
    });
    const declare = (state: GameState) => applyAction(state, 0, { type: "gang", tile: w1, added: false });

    it("lets a Hong Kong Thirteen Orphans rob it", () => {
      const after = declare(withPlayers([konger(), orphans(), emptyPlayer(), emptyPlayer()], { phase: "discard", drewThisTurn: true, current: 0 }));
      expect(after.phase).toBe("claim");
      expect(after.pendingGang).toEqual({ seat: 0, tile: w1, addedTile: w1, concealed: true });
      const rob = getLegalActions(after, 1).find((a) => a.type === "claim")!;
      const won = applyAction(after, 1, rob);
      expect(won.win).toMatchObject({ seat: 1, robbingGang: true });
      expect(scoreWinner(won)?.entries).toMatchObject([{ name: "Thirteen Orphans", fan: "limit" }]);
    });

    it("completes the gang when the Thirteen Orphans passes", () => {
      const after = declare(withPlayers([konger(), orphans(), emptyPlayer(), emptyPlayer()], { phase: "discard", drewThisTurn: true, current: 0 }));
      const resumed = applyAction(after, 1, { type: "pass" });
      expect(resumed.players[0]!.melds).toEqual([{ kind: "gang", tiles: [w1, w1, w1, w1], exposed: false }]);
      expect(resumed.players[0]!.concealed[w1]).toBe(0);
      expect(resumed).toMatchObject({ phase: "discard", current: 0, pendingGang: null, gangStreak: 1 });
    });

    it("cannot be robbed by an ordinary wait", () => {
      const waiting: PlayerState = { concealed: parseHand("1w 1w 2t 3t 4t 5o 6o 7o 2o 3o 4o 9t 9t"), melds: [], discards: [], flowers: [] };
      const after = declare(withPlayers([konger(), waiting, emptyPlayer(), emptyPlayer()], { phase: "discard", drewThisTurn: true, current: 0 }));
      expect(after.phase).toBe("discard");
      expect(after.players[0]!.melds).toHaveLength(1);
    });
  });

  it("respects the minimum fan when offering a gang to rob", () => {
    const w9 = parseTile("9w");
    const robber: PlayerState = {
      concealed: parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const konger: PlayerState = {
      concealed: parseHand("9w 2w 3w 4w 5w 6w 7w 1w 2w 3w 4w 5w 6w"),
      melds: [{ kind: "peng", tiles: [w9, w9, w9], exposed: true }],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([konger, robber, emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      drewThisTurn: true,
      current: 0,
      hongKong: { minFan: 99 },
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    const after = applyAction(state, 0, gang);

    // Below the (absurdly high) minimum fan, so the rob isn't offered at all.
    expect(after.phase).toBe("discard");
    expect(after.openClaims).toEqual([]);
  });

  it("claims a gang from a discard (large gang)", () => {
    const w1 = parseTile("1w");
    const discarder: PlayerState = {
      concealed: parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const claimer: PlayerState = {
      concealed: parseHand("1w 1w 1w 2w 4w 5w 7w 8w 9w dong nan xi bei"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([discarder, claimer, emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      current: 0,
    });
    const after = applyAction(state, 0, { type: "discard", tile: w1 });
    expect(after.openClaims).toEqual([{ seat: 1, type: "gang" }]);

    const claimAction = getLegalActions(after, 1).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [w1, w1, w1, w1] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toMatchObject([
      { kind: "gang", tiles: [w1, w1, w1, w1], exposed: true },
    ]);
    expect(claimed.gangStreak).toBe(1);
    expect(claimed.current).toBe(1);
    expect(claimed.phase).toBe("discard");
  });

  it("scores a self-pick on a gang replacement as win by gang", () => {
    const p0: PlayerState = {
      concealed: parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    // Force the replacement to be 9w by stacking the wall: after dealing we
    // don't care — instead, pre-seed the wall's own tail with 9w.
    const state = withPlayers([p0, emptyPlayer(), emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      gangStreak: 0,
    });
    // Put 9w at the dead-wall tail.
    const wall = state.wall.slice();
    wall[wall.length - 1] = parseTile("9w");
    const seeded = { ...state, wall };

    // The concealed gang of 1w: remove 4x1w, draw replacement (9w) -> tenpai
    // was 1w1w1w1w + ... 9w (14 tiles). Removing the gang leaves
    // 2w3w4w 5w6w7w 8w8w8w 9w (10) + replacement 9w -> win.
    const afterKong = applyAction(seeded, 0, {
      type: "gang",
      tile: parseTile("1w"),
      added: false,
    });
    expect(afterKong.drewThisTurn).toBe(true);
    expect(hasHongKongWinShape(afterKong.players[0]!)).toBe(true);

    const won = applyAction(afterKong, 0, { type: "zimo" });
    expect(won.win?.byGang).toBe(true);
    expect(won.win?.byDoubleGang).toBe(false);
    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Win by Gang");
  });
});

describe("earthly hand", () => {
  function emptyPlayer(): PlayerState {
    return { concealed: empty(), melds: [], discards: [], flowers: [] };
  }

  it("disqualifies Earthly Hand if the dealer gang'd before their first discard", () => {
    const dealer: PlayerState = {
      concealed: parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const claimer: PlayerState = {
      concealed: parseHand("9w 9w 1t 2t 3t 4t 5t 6t 7o 8o 9o dong dong"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [dealer, claimer, emptyPlayer(), emptyPlayer()],
      phase: "discard",
      current: 0,
      dealer: 0,
      discards: 0,
      drewThisTurn: true,
    });

    const afterGang = applyAction(state, 0, { type: "gang", tile: parseTile("1w"), added: false });

    const afterDiscard = applyAction(afterGang, 0, { type: "discard", tile: parseTile("9w") });
    expect(afterDiscard.discards).toBe(1);
    expect(afterDiscard.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(afterDiscard, 1, { type: "claim", meld: [parseTile("9w"), parseTile("9w"), parseTile("9w")] });
    expect(won.win?.seat).toBe(1);
    expect(won.win?.earthly).toBe(false);
  });

  it("still recognizes Earthly Hand with no kong beforehand", () => {
    const dealer: PlayerState = {
      concealed: parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w 2t 3t 4t"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const claimer: PlayerState = {
      concealed: parseHand("9w 9w 1t 2t 3t 4t 5t 6t 7o 8o 9o dong dong"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [dealer, claimer, emptyPlayer(), emptyPlayer()],
      phase: "discard",
      current: 0,
      dealer: 0,
      discards: 0,
      drewThisTurn: true,
    });

    const afterDiscard = applyAction(state, 0, { type: "discard", tile: parseTile("9w") });
    expect(afterDiscard.discards).toBe(1);
    expect(afterDiscard.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(afterDiscard, 1, { type: "claim", meld: [parseTile("9w"), parseTile("9w"), parseTile("9w")] });
    expect(won.win?.seat).toBe(1);
    expect(won.win?.earthly).toBe(true);
  });
});

describe("consecutive dealer bonus", () => {
  it("adds +1 fan per prior consecutive dealer retention when enabled", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      dealerStreak: 3,
      hongKong: { consecutiveDealerBonus: true },
      win: { seat: 0, type: "zimo" },
    });
    const score = scoreWinner(state)!;
    const entry = score.entries.find((e) => e.name === "Consecutive Dealer");
    expect(entry).toMatchObject({ name: "Consecutive Dealer", fan: 2 });
  });

  it("adds no bonus entry when the option is off", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      dealerStreak: 3,
      hongKong: { consecutiveDealerBonus: false },
      win: { seat: 0, type: "zimo" },
    });
    const score = scoreWinner(state)!;
    expect(score.entries.find((e) => e.name === "Consecutive Dealer")).toBeUndefined();
  });
});

describe("flowers", () => {
  it("reveals a flower on draw and replaces it from the wall's own tail", () => {
    // testWall() puts flowers at the head, so the first draw is a flower.
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "draw",
      current: 0,
    });
    const after = applyAction(state, 0, { type: "draw" });
    expect(after.players[0]!.flowers).toHaveLength(1);
    expect(after.players[0]!.flowers[0]!).toBeGreaterThanOrEqual(34);
    expect(after.replacementDraws).toBe(1);
    expect(after.phase).toBe("discard");
    const total = fullHandCounts(after.players[0]!).reduce((a, b) => a + b, 0);
    expect(total).toBe(1);
  });
});

describe("settlement & next hand", () => {
  it("converts fan to points with a cap", () => {
    expect(fanToPoints("limit")).toBe(1024);
    expect(fanToPoints(0)).toBe(1);
    expect(fanToPoints(3)).toBe(8);
    expect(fanToPoints(9)).toBe(512);
  });

  it.each([5, 8, 10, 13])("preserves a %i-fan cap across hands and caps ordinary and limit payouts", (capFan) => {
    const game = createGame({ fanCap: capFan });
    expect(createGame(nextHandConfig(game))).toMatchObject({ hongKong: { fanCap: capFan } });
    expect(fanToPoints(capFan - 1, { capFan })).toBe(2 ** (capFan - 1));
    expect(fanToPoints(capFan, { capFan })).toBe(2 ** capFan);
    expect(fanToPoints(capFan + 1, { capFan })).toBe(2 ** capFan);
    expect(fanToPoints("limit", { capFan })).toBe(2 ** capFan);
    expect(fanToPoints("limit", { capFan, halfSpicy: true })).toBe(2 ** capFan);
  });

  it("halves the halfSpicy growth rate past 4 fan (doubling every two fan instead of one)", () => {
    // Fan 1-4 unaffected: identical to the default 2^fan curve.
    expect(fanToPoints(1, { halfSpicy: true })).toBe(2);
    expect(fanToPoints(2, { halfSpicy: true })).toBe(4);
    expect(fanToPoints(3, { halfSpicy: true })).toBe(8);
    expect(fanToPoints(4, { halfSpicy: true })).toBe(16);
    // Past 4: each odd fan is 1.5x the fan below it; each even fan is 2x the fan two below it.
    expect(fanToPoints(5, { halfSpicy: true })).toBe(24);
    expect(fanToPoints(6, { halfSpicy: true })).toBe(32);
    expect(fanToPoints(7, { halfSpicy: true })).toBe(48);
    expect(fanToPoints(8, { halfSpicy: true })).toBe(64);
    expect(fanToPoints(9, { halfSpicy: true })).toBe(96);
    expect(fanToPoints(10, { halfSpicy: true })).toBe(128);
    expect(fanToPoints("limit", { halfSpicy: true })).toBe(1024);
  });

  it("still clamps halfSpicy points to capPoints once the curve reaches it", () => {
    expect(fanToPoints(12, { halfSpicy: true, capFan: 8 })).toBe(256); // lands exactly on the cap
    expect(fanToPoints(13, { halfSpicy: true, capFan: 8 })).toBe(256); // would be 384 uncapped
  });

  it("settles a self-draw win: each opponent pays the base, the dealer included", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      win: { seat: 1, type: "zimo" },
    });
    const s = hongKongSettlement(state)!;
    // All Chi (1) + Zimo (1) + Fully Concealed (1) = 3 fan → 8 points.
    expect(s.fan).toBe(3);
    expect(s.deltas).toEqual([-8, 24, -8, -8]);
    expect(s.base).toBe(8);
    expect(s.payments).toEqual([
      { seat: 0, points: 8 },
      { seat: 2, points: 8 },
      { seat: 3, points: 8 },
    ]);
  });

  it("pays a dealer's self-draw at the same rate", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      win: { seat: 0, type: "zimo" },
    });
    const s = hongKongSettlement(state)!;
    expect(s.base).toBe(8);
    expect(s.payments).toEqual([
      { seat: 1, points: 8 },
      { seat: 2, points: 8 },
      { seat: 3, points: 8 },
    ]);
    expect(s.points).toBe(24);
  });

  it("uses the game's own halfSpicy setting by default, without needing an explicit config", () => {
    // Below four fan half spicy pays the same, so this only shows the setting is read.
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      hongKong: { halfSpicy: true },
      win: { seat: 1, type: "zimo" },
    });
    const s = hongKongSettlement(state)!;
    expect(s.fan).toBe(3);
    expect(s.deltas).toEqual([-8, 24, -8, -8]);
  });

  it("uses the game's own fanCap setting by default, without needing an explicit config", () => {
    const winner = makePlayer(parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 5w 6w 7w"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      hongKong: { fanCap: 5 },
      win: { seat: 1, type: "zimo" },
    });
    const s = hongKongSettlement(state)!;
    expect(s.base).toBe(32);
  });

  it("pays less under halfSpicy once fan climbs past the 4-fan kink, for the same hand", () => {
    const winner = makePlayer(parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 5w 6w 7w"));
    const baseConfig: Fixture = {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      win: { seat: 1, type: "zimo" },
      dealer: 0,
    };
    const full = hongKongSettlement(makeState([empty(), empty(), empty(), empty()], baseConfig))!;
    const half = hongKongSettlement(
      makeState([empty(), empty(), empty(), empty()], { ...baseConfig, hongKong: { halfSpicy: true } }),
    )!;
    expect(full.fan).toBe(half.fan); // same hand — halfSpicy changes points, never fan
    expect(half.points).toBeLessThan(full.points);
  });

  it("settles a discard win: only the discarder pays, double the base, the dealer included", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      win: { seat: 1, type: "hu", discarder: 0, tile: parseTile("dong") },
    });
    const s = hongKongSettlement(state)!;
    // All Chi (1) + Fully Concealed (1) = 2 fan → 4.
    expect(s.fan).toBe(2);
    expect(s.deltas).toEqual([-8, 8, 0, 0]);
    expect(s.base).toBe(4);
    expect(s.payments).toEqual([{ seat: 0, points: 8 }]);
  });

  it("settles a discard win between non-dealers", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w nan"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      win: { seat: 1, type: "hu", discarder: 2, tile: parseTile("nan") },
    });
    const s = hongKongSettlement(state)!;
    expect(s.base).toBe(4);
    expect(s.payments).toEqual([{ seat: 2, points: 8 }]);
  });

  it("passes the deal to the fixed next seat when a non-dealer wins, and carries scores", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      scores: [10, 20, 30, 40],
      win: { seat: 1, type: "zimo" },
    });
    const next = nextHandConfig(state, 5);
    expect(next.dealer).toBe(1);
    expect(next.scores).toEqual([10 - 8, 20 + 24, 30 - 8, 40 - 8]);
    expect(next.handNumber).toBe(2);
  });

  it("passes the deal to the fixed next seat, not to the winner, when they differ", () => {
    // Dealer is seat 0; seat 2 wins (not the seat that would be next in turn
    // order). The deal must still go to seat 1 (nextSeat(0)), not to seat 2.
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), makePlayer(empty()), winner, makePlayer(empty())],
      phase: "won",
      dealer: 0,
      win: { seat: 2, type: "zimo" },
    });
    const next = nextHandConfig(state, 5);
    expect(next.dealer).toBe(1);
  });

  it("keeps the same dealer when the dealer wins", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 5);
    expect(next.dealer).toBe(0);
    expect(next.dealerStreak).toBe(2);
  });

  it("keeps the same dealer on a draw game", () => {
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "draw-game",
      dealer: 2,
      dealerStreak: 3,
    });
    const next = nextHandConfig(state, 5);
    expect(next.dealer).toBe(2);
    expect(next.dealerStreak).toBe(4);
  });

  it("advances the prevalent wind only after 4 distinct dealer terms", () => {
    let state = makeState([empty(), empty(), empty(), empty()], {
      phase: "won",
      players: [
        makePlayer(empty()),
        makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong")),
        makePlayer(empty()),
        makePlayer(empty()),
      ],
      dealer: 0,
      prevalentWind: "dong",
      dealerTermsThisRound: 1,
      roundsCompleted: 0,
      win: { seat: 1, type: "zimo" },
    });
    // Term 1 -> 2 (dealer 0 -> 1): still round 1, wind unchanged.
    let next = nextHandConfig(state);
    expect(next.dealer).toBe(1);
    expect(next.dealerTermsThisRound).toBe(2);
    expect(next.prevalentWind).toBe("dong");
    expect(next.roundsCompleted).toBe(0);

    // Fast-forward to term 4 of the round (dealer 3, term 4) and have them lose
    // the deal — this is the transition that should close out the round.
    state = makeState([empty(), empty(), empty(), empty()], {
      phase: "won",
      players: [
        makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong")),
        makePlayer(empty()),
        makePlayer(empty()),
        makePlayer(empty()),
      ],
      dealer: 3,
      prevalentWind: "dong",
      dealerTermsThisRound: 4,
      roundsCompleted: 0,
      win: { seat: 0, type: "zimo" },
    });
    next = nextHandConfig(state);
    expect(next.dealer).toBe(0);
    expect(next.dealerTermsThisRound).toBe(1);
    expect(next.prevalentWind).toBe("nan");
    expect(next.roundsCompleted).toBe(1);
  });
});

describe("minimum fan", () => {
  it("blocks a win below the configured minimum fan", () => {
    // 2 chis + 2 pengs + pair, mixed suits: only Zimo + Fully Concealed (2 fan).
    const winning = parseHand("1w 2w 3w 4w 5w 6w 7t 7t 7t 8t 8t 8t 9o 9o");

    const noMin = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      discards: 1,
      hongKong: { minFan: 0 },
    });
    expect(getLegalActions(noMin, 0).some((a) => a.type === "zimo")).toBe(true);

    const withMin = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      discards: 1,
      hongKong: { minFan: 3 },
    });
    expect(getLegalActions(withMin, 0).some((a) => a.type === "zimo")).toBe(false);
  });

  it("counts the no-flowers bonus toward the minimum fan", () => {
    // Same 2-fan hand (Zimo + Fully Concealed); the no-flowers house rule
    // adds the 3rd fan, so it clears the minimum where it otherwise wouldn't.
    const winning = parseHand("1w 2w 3w 4w 5w 6w 7t 7t 7t 8t 8t 8t 9o 9o");
    const state = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      discards: 1,
      hongKong: { minFan: 3, noFlowersBonus: true },
    });
    expect(getLegalActions(state, 0).some((a) => a.type === "zimo")).toBe(true);
  });
});

describe("seat wind", () => {
  it("scores Seat Wind by dealer-relative wind, not fixed physical seat", () => {
    // Under dealer 1, seat 2 is South (nan).
    const winning = parseHand("nan nan nan 1w 2w 3w 4t 5t 6t 7o 8o 9o 5w 5w");
    const state = makeState([empty(), empty(), winning, empty()], {
      phase: "discard",
      current: 2,
      dealer: 1,
      drewThisTurn: true,
      discards: 4,
      // avoid the heavenly-hand (discards === 0) special case,,
    });
    const won = applyAction(state, 2, { type: "zimo" });
    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Seat Wind");
  });
});

describe("wenzhou", () => {
  it("deals 16 concealed tiles per seat and reveals a joker tile", () => {
    const game = createGame({ ruleset: "wenzhou", seed: 1234 });
    for (const player of game.players) {
      expect(fullHandCounts(player).reduce((a, b) => a + b, 0)).toBe(16);
    }
    expect(wz(game).jokerTile).not.toBeNull();
    expect(wz(game).jokerTile).toBe(game.wall[game.wall.length - 1]);
    expect(game.ruleset).toBe("wenzhou");
  });

  it("has no joker state and deals 13 tiles for Hong Kong", () => {
    const game = createGame({ seed: 1234 });
    expect(game).not.toHaveProperty("wenzhou");
    expect(game.players[1]!.concealed.reduce((a, b) => a + b, 0)).toBe(13);
  });

  it("offers zimo on a wildcard-completed hand with no fan requirement at all", () => {
    const joker = parseTile("9o");
    // 4 real pengs + pair, plus a peng of 5o completed by the joker itself
    // (2 real 5o + 1 joker) — 16 concealed + the joker as lastDraw = 17.
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o 9o",
    );
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      lastDraw: joker,
      ruleset: "wenzhou",
      hongKong: { minFan: 99 },
      wenzhou: { jokerTile: joker },
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(true);

    const won = applyAction(state, 0, { type: "zimo" });
    expect(won.phase).toBe("won");
    expect(won.win?.seat).toBe(0);
    // No fan/scoring concept in Wenzhou at all.
    expect(scoreWinner(won)).toBeNull();
    expect(hongKongSettlement(won)).toBeNull();
  });

  it("does not let White Dragon substitute for a non-joker tile in a win", () => {
    const joker = parseTile("9o");
    // Same 4 pengs + pair, but the 5th peng would need White Dragon to stand
    // in for 5o — which it can't, since Caishen only substitutes for the
    // joker (9o), not for 5o. So the hand is not a win.
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o bai",
    );
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      lastDraw: parseTile("bai"),
      ruleset: "wenzhou",
      hongKong: { minFan: 99 },
      wenzhou: { jokerTile: joker },
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(false);
  });

  it("lets White Dragon complete a meld of the joker's own identity in a win", () => {
    const joker = parseTile("9o");
    // "9o 9o bai" is a peng of 9o — bai substitutes for 9o specifically.
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 9o 9o bai",
    );
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      lastDraw: parseTile("bai"),
      ruleset: "wenzhou",
      hongKong: { minFan: 99 },
      wenzhou: { jokerTile: joker },
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(true);
  });

  it("offers hu on a discard that wildcard-completes another seat's hand", () => {
    const joker = parseTile("9o");
    const discarder = parseHand("3w 4w 5w 6w 7w 8w 1o 2o 3o dong nan xi bei zhong fa bai 9o");
    // 4 real pengs + pair, needing exactly the discarded 5o (with the
    // joker already in hand completing the pair) to finish.
    const claimant = parseHand("1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan 9o 5o 5o");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const five = parseTile("5o");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(after, 1, { type: "claim", meld: [] });
    expect(won.win?.seat).toBe(1);
    expect(won.win?.type).toBe("hu");
    expect(scoreWinner(won)).toBeNull();
  });

  it("getLegalActions actually offers a claim action for a Wenzhou hu completed by a chi + a held joker", () => {
    // The discarded 5t completes a run with the joker as 4t; no peng or gang of 5t is possible,
    // so the hu must come from the win check rather than meld enumeration.
    const joker = parseTile("9o");
    const discarder = parseHand("1t 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o xi bei zhong fa bai");
    const claimant = parseHand("1w 1w 1w dong dong dong zhong zhong zhong fa fa fa bai bai 3t 9o");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const five_t = parseTile("5t");
    expect(claimant[five_t]).toBe(0);
    const after = applyAction(state, 0, { type: "discard", tile: five_t });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const offered = getLegalActions(after, 1);
    const claimAction = offered.find((a) => a.type === "claim");
    expect(claimAction).toBeDefined();

    const won = applyAction(after, 1, claimAction!);
    expect(won.win?.seat).toBe(1);
    expect(won.win?.type).toBe("hu");
  });

  it("credits the winner's own score by one win, not fan-based points", () => {
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o 5o",
    );
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      ruleset: "wenzhou",
      scores: [3, 0, 0, 0],
      wenzhou: { jokerTile: parseTile("9o") },
    });
    const won = applyAction(state, 0, { type: "zimo" });
    const next = nextHandConfig(won);
    expect(next.scores).toEqual([4, 0, 0, 0]);
    expect(next.ruleset).toBe("wenzhou");
  });

  it("claims a peng completed by a wildcard", () => {
    const joker = parseTile("9o");
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const claimant = parseHand("1w 9o 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const one = parseTile("1w");
    const after = applyAction(state, 0, { type: "discard", tile: one });
    expect(after.openClaims).toEqual([{ seat: 1, type: "peng" }]);

    const claimAction = getLegalActions(after, 1).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [one, one, joker] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toMatchObject([{ kind: "peng", tiles: [one, one, joker], exposed: true }]);
    expect(claimed.players[1]!.concealed[one]).toBe(0);
    expect(claimed.players[1]!.concealed[joker]).toBe(0);
  });

  it("claims a chi completed by a wildcard", () => {
    const joker = parseTile("9o");
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5t 5t");
    // Holds 7t (not 6t) — only the 5t-6t-7t window can succeed, needing a
    // single wildcard for the missing 6t; the other two windows would each
    // need 2 wildcards, more than the one joker held.
    const claimant = parseHand("7t 9o 2o 3o 4o 5o 6o 7o 8o dong nan xi bei");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const five = parseTile("5t");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.openClaims).toEqual([{ seat: 1, type: "chi" }]);

    const seven = parseTile("7t");
    const claimAction = getLegalActions(after, 1).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [five, joker, seven] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toMatchObject([{ kind: "chi", tiles: [five, joker, seven], exposed: true }]);
  });

  it("declares a concealed gang using wildcards, but only with at least one real anchor tile", () => {
    const joker = parseTile("9o");
    // 2 real 1w + 2 jokers: enough total, and the 1w anchor is real.
    const hand = parseHand("1w 1w 9o 9o 2t 3t 4t 5t 6t 7t 8t 9t dong nan xi bei zhong");
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      drewThisTurn: true,
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const one = parseTile("1w");
    const gangAction = getLegalActions(state, 0).find((a) => a.type === "gang" && !a.added);
    expect(gangAction).toEqual({ type: "gang", tile: one, added: false });

    const after = applyAction(state, 0, gangAction!);
    expect(after.players[0]!.melds).toMatchObject([
      { kind: "gang", tiles: [one, one, joker, joker], exposed: false },
    ]);
    expect(after.players[0]!.concealed[one]).toBe(0);
    expect(after.players[0]!.concealed[joker]).toBe(0);
  });

  it("never offers a concealed gang of a tile with zero real copies, even with enough wildcards to spare", () => {
    const joker = parseTile("9o");
    // 4 jokers give plenty of wildcard budget, but 0 real 1w anywhere in the
    // hand — no anchor for "a gang of 1w" specifically, even though every
    // *other* tile actually held (even a single real copy) separately
    // qualifies using 3 of the 4 wildcards each.
    const hand = parseHand("9o 9o 9o 9o 2t 3t 4t 5t 6t 7t 8t 9t dong nan xi bei zhong");
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      drewThisTurn: true,
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const one = parseTile("1w");
    const gangActions = getLegalActions(state, 0).filter((a) => a.type === "gang" && !a.added);
    expect(gangActions.some((a) => a.type === "gang" && a.tile === one)).toBe(false);
    expect(gangActions.some((a) => a.type === "gang" && a.tile === joker)).toBe(true);
    expect(gangActions.some((a) => a.type === "gang" && a.tile === parseTile("2t"))).toBe(true);
  });

  it("upgrades a peng to a gang using a wildcard for the fourth tile", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");
    const p0: PlayerState = {
      concealed: parseHand("9o 2t 3t 4t 5t 6t 7t 8t 9t dong nan xi bei"),
      melds: [{ kind: "peng", tiles: [one, one, one], exposed: true }],
      discards: [],
      flowers: [],
    };
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [p0, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "discard",
      drewThisTurn: true,
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: { ...SIMPLIFIED_WENZHOU_RULES, allowWildcardGangUpgrade: true } },
    });
    expect(getLegalActions(withWenzhouRules(state, SIMPLIFIED_WENZHOU_RULES), 0).some(a => a.type === "gang" && a.added)).toBe(false);
    const addedGang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added);
    expect(addedGang).toEqual({ type: "gang", tile: one, added: true });

    // No other seat holds anything to rob it with (all empty), so the gang
    // completes immediately, preserving the peng's original real tiles and
    // appending the wildcard as the fourth.
    const after = applyAction(state, 0, addedGang!);
    expect(after.phase).toBe("discard");
    expect(after.players[0]!.melds).toMatchObject([
      { kind: "gang", tiles: [one, one, one, joker], exposed: true },
    ]);
    expect(after.players[0]!.concealed[joker]).toBe(0);
  });

  it("keeps the robbing window open on an added gang, then resolves it via the stored addedTile once nobody claims it", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");
    const p0: PlayerState = {
      concealed: parseHand("9o 2t 3t 4t 5t 6t 7t 8t 9t dong nan xi bei"),
      melds: [{ kind: "peng", tiles: [one, one, one], exposed: true }],
      discards: [],
      flowers: [],
    };
    // Seat 1 holds a hand that's one 1w away from winning, so it can rob —
    // opening the claim window instead of resolving instantly.
    const robber = parseHand(
      "1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o 5o",
    );
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [p0, makePlayer(robber), makePlayer(empty()), makePlayer(empty())],
      phase: "discard",
      drewThisTurn: true,
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: { ...SIMPLIFIED_WENZHOU_RULES, allowWildcardGangUpgrade: true } },
    });
    expect(getLegalActions(withWenzhouRules(state, SIMPLIFIED_WENZHOU_RULES), 0).some(a => a.type === "gang" && a.added)).toBe(false);
    const addedGang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    const after = applyAction(state, 0, addedGang);
    expect(after.phase).toBe("claim");
    expect(after.pendingGang).toEqual({ seat: 0, tile: one, addedTile: joker, concealed: false });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    // Seat 1 declines — the window elapses and the gang completes for real.
    const passed = applyAction(after, 1, { type: "pass" });
    expect(passed.players[0]!.melds).toMatchObject([
      { kind: "gang", tiles: [one, one, one, joker], exposed: true },
    ]);
    expect(passed.players[0]!.concealed[joker]).toBe(0);
  });

  it("claims a discarded wildcard as a peng of an unrelated identity", () => {
    const joker = parseTile("9o");
    const five = parseTile("5o");
    // The discarder holds and discards one physical copy of the joker
    // tile — a mistaken discard, unrelated to the joker's own rank.
    const discarder = parseHand("9o 1w 2w 3w 4w 5w 6w 7w 8w 9w dong nan xi bei");
    // The claimant holds a real 5o plus their own separate joker copy — 0
    // of the 3 physical tiles forming this peng share an identity with the
    // discard itself.
    const claimant = parseHand("5o 9o 1t 2t 3t 4t 5t 6t 7t 8t dong nan xi");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const after = applyAction(state, 0, { type: "discard", tile: joker });
    expect(after.openClaims).toEqual([{ seat: 1, type: "peng" }]);

    const claimAction = getLegalActions(after, 1).find(
      (a) => a.type === "claim" && a.meld.includes(five),
    )!;
    expect(claimAction).toEqual({ type: "claim", meld: [five, joker, joker] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toMatchObject([
      { kind: "peng", tiles: [five, joker, joker], exposed: true },
    ]);
    expect(claimed.players[1]!.concealed[five]).toBe(0);
    expect(claimed.players[1]!.concealed[joker]).toBe(0);
  });

  it("claims a discarded wildcard into a chi entirely unrelated to the wildcard's own suit or rank", () => {
    const joker = parseTile("9o");
    const two = parseTile("2w");
    const three = parseTile("3w");
    const discarder = parseHand("9o 1o 2o 3o 4o 5o 6o 7o 8o dong nan xi bei");
    const claimant = parseHand("2w 3w 1t 2t 3t 4t 5t 6t 7t 8t dong nan xi");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const after = applyAction(state, 0, { type: "discard", tile: joker });
    expect(after.openClaims).toEqual([{ seat: 1, type: "chi" }]);

    const claimAction = getLegalActions(after, 1).find(
      (a) => a.type === "claim" && a.meld.includes(two) && a.meld.includes(three),
    )!;
    expect(claimAction.type).toBe("claim");
    if (claimAction.type === "claim") {
      expect([...claimAction.meld].sort((a, b) => a - b)).toEqual([two, three, joker].sort((a, b) => a - b));
    }

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toHaveLength(1);
    expect(claimed.players[1]!.melds[0]!.kind).toBe("chi");
  });

  it("claims a discarded caishen into a chi as the joker tile", () => {
    // Joker is 4t; the claimant holds 5t 6t. A discarded White Dragon stands
    // in for 4t specifically, completing the 4t-5t-6t run.
    const joker = parseTile("4t");
    const bai = parseTile("bai");
    const five = parseTile("5t");
    const six = parseTile("6t");
    const discarder = parseHand("bai 1o 2o 3o 4o 5o 6o 7o 8o dong nan xi bei");
    const claimant = parseHand("5t 6t 1o 2o 3o 4o 5o 6o 7o 8o dong nan");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const after = applyAction(state, 0, { type: "discard", tile: bai });
    expect(after.openClaims).toEqual([{ seat: 1, type: "chi" }]);

    const claimAction = getLegalActions(after, 1).find(
      (a) => a.type === "claim" && a.meld.includes(five) && a.meld.includes(six),
    )!;
    expect(claimAction.type).toBe("claim");
    if (claimAction.type === "claim") {
      expect([...claimAction.meld].sort((a, b) => a - b)).toEqual([bai, five, six].sort((a, b) => a - b));
    }

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toHaveLength(1);
    expect(claimed.players[1]!.melds[0]!.kind).toBe("chi");
    expect(claimed.players[1]!.melds[0]!.tiles).toEqual([bai, five, six]);
  });

  it("offers both a peng and a gang for 2 real copies + a joker, and a peng leaves the joker in hand", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 2o 3o 4o");
    const claimant = parseHand("1w 1w 9o 2t 3t 4t 5t 6t 7t 8t 9t dong nan");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const after = applyAction(state, 0, { type: "discard", tile: one });
    // One tier-1 entry ("gang", since a gang is formable) — but the offered
    // actions enumerate both a peng and a gang.
    expect(after.openClaims).toEqual([{ seat: 1, type: "gang" }]);

    const claims = getLegalActions(after, 1).filter((a) => a.type === "claim");
    const peng = claims.find((a) => a.type === "claim" && a.meld.length === 3);
    const gang = claims.find((a) => a.type === "claim" && a.meld.length === 4);
    expect(peng).toEqual({ type: "claim", meld: [one, one, one] });
    expect(gang).toEqual({ type: "claim", meld: [one, one, one, joker] });

    // The peng spends only the 2 real 1w + the discard; the joker stays in
    // hand, and it's a peng (no replacement draw), straight back to discard.
    const pengClaimed = applyAction(after, 1, peng!);
    expect(pengClaimed.players[1]!.melds).toMatchObject([
      { kind: "peng", tiles: [one, one, one], exposed: true },
    ]);
    expect(pengClaimed.players[1]!.concealed[joker]).toBe(1);
    expect(pengClaimed.players[1]!.concealed[one]).toBe(0);
    expect(pengClaimed.phase).toBe("discard");
    expect(pengClaimed.current).toBe(1);
  });

  it("offers both a gang and a peng for 3 real copies", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 2o 3o 4o");
    const claimant = parseHand("1w 1w 1w 2t 3t 4t 5t 6t 7t 8t 9t dong nan");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const after = applyAction(state, 0, { type: "discard", tile: one });
    expect(after.openClaims).toEqual([{ seat: 1, type: "gang" }]);
    const claims = getLegalActions(after, 1).filter((a) => a.type === "claim");
    expect(claims).toEqual([
      { type: "claim", meld: [one, one, one, one] },
      { type: "claim", meld: [one, one, one] },
    ]);
  });

  it("offers both a peng and a gang when a discarded wildcard completes a 2-real-copy identity", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");
    const discarder = parseHand("9o 1o 2o 3o 4o 5o 6o 7o 8o dong nan xi bei");
    const claimant = parseHand("1w 1w 9o");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker },
    });
    const after = applyAction(state, 0, { type: "discard", tile: joker });
    expect(after.openClaims).toEqual([{ seat: 1, type: "gang" }]);
    const claims = getLegalActions(after, 1).filter((a) => a.type === "claim");
    expect(claims).toContainEqual({ type: "claim", meld: [one, one, joker] });
    expect(claims).toContainEqual({ type: "claim", meld: [one, one, joker, joker] });
    expect(claims).toHaveLength(2);

    // The peng spends only the 2 real 1w + the discarded wildcard; the
    // claimant's own joker stays in hand.
    const peng = claims.find((a) => a.type === "claim" && a.meld.length === 3)!;
    const pengClaimed = applyAction(after, 1, peng);
    expect(pengClaimed.players[1]!.melds).toMatchObject([
      { kind: "peng", tiles: [one, one, joker], exposed: true },
    ]);
    expect(pengClaimed.players[1]!.concealed[joker]).toBe(1);
    expect(pengClaimed.players[1]!.concealed[one]).toBe(0);
  });
});

describe("wenzhou canonical rules", () => {
  it("SIMPLIFIED_WENZHOU_RULES and CANONICAL_WENZHOU_RULES enable opposite canonical flags and disable house rules", () => {
    const flags = Object.keys(SIMPLIFIED_WENZHOU_RULES).filter((k) => k !== "simplified") as (keyof WenzhouRules)[];
    expect(SIMPLIFIED_WENZHOU_RULES.simplified).toBe(true);
    expect(CANONICAL_WENZHOU_RULES.simplified).toBe(false);
    for (const flag of flags) {
      expect(SIMPLIFIED_WENZHOU_RULES[flag]).toBe(false);
      expect(CANONICAL_WENZHOU_RULES[flag]).toBe(flag !== "allowWildcardGangUpgrade");
    }
  });

  describe("niuPairRestriction", () => {
    const joker = parseTile("9o");
    // Pair is nan + the joker — no real partner for nan at all.
    const claimantHand = "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan 9o";

    it("blocks a discard-claimed win whose only pair is wildcard-completed", () => {
      const discarder = parseHand("3w 4w 5w 6w 7w 8w 1o 2o 3o dong nan xi bei zhong fa bai");
      const claimant = parseHand(`${claimantHand} 5o 5o`);
      const state = makeState([discarder, claimant, empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: withRule("niuPairRestriction") },
      });
      const after = applyAction(state, 0, { type: "discard", tile: parseTile("5o") });
      // The two real 5o still make an ordinary gang/peng claim available —
      // it's specifically the *hu* that Niu takes off the table.
      expect(after.openClaims).not.toContainEqual({ seat: 1, type: "hu" });
      expect(after.openClaims).toContainEqual({ seat: 1, type: "gang" });
    });

    it("still offers that same hu without the restriction", () => {
      const discarder = parseHand("3w 4w 5w 6w 7w 8w 1o 2o 3o dong nan xi bei zhong fa bai");
      const claimant = parseHand(`${claimantHand} 5o 5o`);
      const state = makeState([discarder, claimant, empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: SIMPLIFIED_WENZHOU_RULES },
      });
      const after = applyAction(state, 0, { type: "discard", tile: parseTile("5o") });
      expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);
    });

    it("still allows self-drawing the same hand shape", () => {
      const hand = parseHand(`${claimantHand} 5o 5o 5o`);
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "discard",
        current: 0,
        drewThisTurn: true,
        lastDraw: parseTile("5o"),
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: withRule("niuPairRestriction") },
      });
      expect(getLegalActions(state, 0).some((a) => a.type === "zimo")).toBe(true);
    });
  });

  describe("deadWall", () => {
    it("shortens tilesRemaining by the reserved 16 tiles", () => {
      const wall = buildFullWall(false);
      const state = makeState([empty(), empty(), empty(), empty()], {
        ruleset: "wenzhou",
        wall,
        wenzhou: { jokerTile: wall[wall.length - 1]!, rules: withRule("deadWall") },
      });
      expect(tilesRemaining(state)).toBe(wall.length - WENZHOU_DEAD_WALL_SIZE);
    });

    it("triggers an exhaustive draw 16 tiles before the whole wall is gone", () => {
      const wall = buildFullWall(false);
      const state = makeState([empty(), empty(), empty(), empty()], {
        phase: "draw",
        current: 0,
        ruleset: "wenzhou",
        wall,
        wallIndex: wall.length - WENZHOU_DEAD_WALL_SIZE,
        wenzhou: { jokerTile: wall[wall.length - 1]!, rules: withRule("deadWall") },
      });
      expect(applyAction(state, 0, { type: "draw" }).phase).toBe("draw-game");
    });

    it("would still draw normally at that same point without the dead wall", () => {
      const wall = buildFullWall(false);
      const state = makeState([empty(), empty(), empty(), empty()], {
        phase: "draw",
        current: 0,
        ruleset: "wenzhou",
        wall,
        wallIndex: wall.length - WENZHOU_DEAD_WALL_SIZE,
        wenzhou: { jokerTile: wall[wall.length - 1]!, rules: SIMPLIFIED_WENZHOU_RULES },
      });
      expect(applyAction(state, 0, { type: "draw" }).phase).toBe("discard");
    });
  });

  describe("noDiscardingWildcards", () => {
    it("excludes the wildcard from legal discards when another tile is available", () => {
      const joker = parseTile("9o");
      const hand = parseHand("1w 2w 9o");
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: withRule("noDiscardingWildcards") },
      });
      const discards = getLegalActions(state, 0)
        .filter((a) => a.type === "discard")
        .map((a) => a.tile);
      expect(discards.sort((a, b) => a - b)).toEqual([parseTile("1w"), parseTile("2w")].sort((a, b) => a - b));
    });

    it("allows discarding the wildcard when it's the only tile left (the narrow exception)", () => {
      const joker = parseTile("9o");
      const hand = parseHand("9o");
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: withRule("noDiscardingWildcards") },
      });
      const discards = getLegalActions(state, 0)
        .filter((a) => a.type === "discard")
        .map((a) => a.tile);
      expect(discards).toEqual([joker]);
    });
  });

  describe("noWildcardClaims", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");

    it("stops a held wildcard from funding a claimed peng off a real discard", () => {
      const discarder = parseHand("1w 1o 2o 3o 4o 5o 6o 7o 8o dong nan xi bei");
      const claimant = parseHand("1w 9o");
      const state = makeState([discarder, claimant, empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: withRule("noWildcardClaims") },
      });
      const after = applyAction(state, 0, { type: "discard", tile: one });
      expect(after.openClaims).toEqual([]);
    });

    it("still allows claiming a discarded wildcard itself to complete a real-anchored peng", () => {
      const discarder = parseHand("9o 1o 2o 3o 4o 5o 6o 7o 8o dong nan xi bei");
      const claimant = parseHand("1w 1w");
      const state = makeState([discarder, claimant, empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: withRule("noWildcardClaims") },
      });
      const after = applyAction(state, 0, { type: "discard", tile: joker });
      expect(after.openClaims).toEqual([{ seat: 1, type: "peng" }]);
    });

    it("stops a held wildcard from upgrading an already-exposed peng to a gang", () => {
      const player: PlayerState = {
        concealed: parseHand("9o"),
        melds: [{ kind: "peng", tiles: [one, one, one], exposed: true }],
        discards: [],
        flowers: [],
      };
      const state = makeState([empty(), empty(), empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        players: [player, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
        wenzhou: { jokerTile: joker, rules: { ...withRule("noWildcardClaims"), allowWildcardGangUpgrade: true } },
      });
      expect(getLegalActions(state, 0).filter((a) => a.type === "gang")).toEqual([]);
    });

    it("allows that added-gang upgrade when the house rule is enabled", () => {
      const player: PlayerState = {
        concealed: parseHand("9o"),
        melds: [{ kind: "peng", tiles: [one, one, one], exposed: true }],
        discards: [],
        flowers: [],
      };
      const state = makeState([empty(), empty(), empty(), empty()], {
        phase: "discard",
        drewThisTurn: true,
        current: 0,
        ruleset: "wenzhou",
        players: [player, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
        wenzhou: { jokerTile: joker, rules: { ...SIMPLIFIED_WENZHOU_RULES, allowWildcardGangUpgrade: true } },
      });
      expect(getLegalActions(state, 0).filter((a) => a.type === "gang")).toEqual([
        { type: "gang", tile: one, added: true },
      ]);
    });
  });

  describe("discardPriority", () => {
    it("excludes suited tiles while any honor tile remains in hand", () => {
      const hand = parseHand("1w 2w dong");
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: parseTile("9o"), rules: withRule("discardPriority") },
      });
      const discards = getLegalActions(state, 0)
        .filter((a) => a.type === "discard")
        .map((a) => a.tile);
      expect(discards).toEqual([parseTile("dong")]);
    });

    it("allows any tile once no honor remains", () => {
      const hand = parseHand("1w 2w");
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "discard",
        current: 0,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: parseTile("9o"), rules: withRule("discardPriority") },
      });
      const discards = getLegalActions(state, 0)
        .filter((a) => a.type === "discard")
        .map((a) => a.tile);
      expect(discards.sort((a, b) => a - b)).toEqual([parseTile("1w"), parseTile("2w")].sort((a, b) => a - b));
    });
  });

  describe("threeWildcardAutowin", () => {
    it("wins immediately once a draw brings a 3rd wildcard into hand", () => {
      const joker = parseTile("9o");
      const hand = parseHand("9o 9o");
      const wall: TileId[] = [joker, ...buildFullWall(false)];
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "draw",
        current: 0,
        ruleset: "wenzhou",
        wall,
        wallIndex: 0,
        wenzhou: { jokerTile: joker, rules: withRule("threeWildcardAutowin") },
      });
      const after = applyAction(state, 0, { type: "draw" });
      expect(after.phase).toBe("won");
      expect(after.win?.seat).toBe(0);
      expect(after.win?.type).toBe("zimo");
    });

    it("does not trigger on only 2 wildcards", () => {
      const joker = parseTile("9o");
      const hand = parseHand("9o");
      const one = parseTile("1w");
      const wall: TileId[] = [one, ...buildFullWall(false)];
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "draw",
        current: 0,
        ruleset: "wenzhou",
        wall,
        wallIndex: 0,
        wenzhou: { jokerTile: joker, rules: withRule("threeWildcardAutowin") },
      });
      const after = applyAction(state, 0, { type: "draw" });
      expect(after.phase).toBe("discard");
    });

    it("does not trigger without the flag on", () => {
      const joker = parseTile("9o");
      const hand = parseHand("9o 9o");
      const wall: TileId[] = [joker, ...buildFullWall(false)];
      const state = makeState([hand, empty(), empty(), empty()], {
        phase: "draw",
        current: 0,
        ruleset: "wenzhou",
        wall,
        wallIndex: 0,
        wenzhou: { jokerTile: joker, rules: SIMPLIFIED_WENZHOU_RULES },
      });
      const after = applyAction(state, 0, { type: "draw" });
      expect(after.phase).toBe("discard");
    });
  });
});

describe("wenzhou scoringTiers", () => {
  const joker = parseTile("9o");
  const scoringTiersRules = { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true };
  // The chi keeps this a plain Hard hand rather than All Triplets.
  const hardHand = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");

  it("scores a non-dealer's self-draw on their own very first turn (人和) as Double-Limit — Wenzhou's own broader Earthly Hand", () => {
    // 人和: a non-dealer's self-draw on their first turn counts as Earthly Hand.
    const nan = parseTile("nan");
    const dealerHand = parseHand("1o");
    const seat1Hand = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan");
    const wall: TileId[] = [nan, ...buildFullWall(false)];
    let state = makeState([dealerHand, seat1Hand, empty(), empty()], {
      phase: "discard",
      current: 0,
      dealer: 0,
      dealerStreak: 1,
      discards: 0,
      wall,
      wallIndex: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
    });
    state = applyAction(state, 0, { type: "discard", tile: parseTile("1o") });
    expect(state.phase).toBe("draw");
    expect(state.current).toBe(1);
    state = applyAction(state, 1, { type: "draw" });
    expect(getLegalActions(state, 1).some((a) => a.type === "zimo")).toBe(true);
    state = applyAction(state, 1, { type: "zimo" });
    expect(state.win?.seat).toBe(1);
    expect(state.win?.heavenly).toBe(false);
    expect(state.win?.earthly).toBe(true);

    const next = nextHandConfig(state, 1);
    // Double-Limit (4x) at baseStake 2 = amount 8; zimo: winner +24, others -8 each.
    expect(next.scores).toEqual([-8, 24, -8, -8]);
  });

  it("does not extend Earthly Hand to a self-draw outside the dealer's own opening discard window", () => {
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      discards: 4,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo", earthly: false, heavenly: false },
    });
    // A later self-draw is Hard, not Double-Limit.
    const next = nextHandConfig(state, 1);
    expect(next.scores).toEqual([12, -4, -4, -4]); // Hard (2x), not Double-Limit
  });

  it("scores a natural self-draw as Hard (2x) at the base stake for dealerStreak 1", () => {
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    // baseStake=2, multiplier=2 (Hard) -> amount=4; zimo: winner +12, others -4 each.
    expect(next.scores).toEqual([12, -4, -4, -4]);
  });

  it("uses the progressed base stake once the dealer has retained the deal", () => {
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 3,
      // baseStake = 2 + 2*2 = 6
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    // amount = 6*2 = 12; zimo: winner +36, others -12 each.
    expect(next.scores).toEqual([36, -12, -12, -12]);
  });

  it("caps the base stake at 8 past the 4th dealer term", () => {
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 10,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    // baseStake capped at 8, amount = 16; zimo: winner +48, others -16 each.
    expect(next.scores).toEqual([48, -16, -16, -16]);
  });

  it("scores a claimed win completed by a wildcard as Soft (1x), paid only by the discarder", () => {
    // Pair is nan + the discarded joker itself — needs a physical wildcard,
    // so this is Soft, not Hard.
    const claimant = parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan");
    const state = makeState([empty(), claimant, empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 1, type: "hu", tile: joker, discarder: 2 },
    });
    const next = nextHandConfig(state, 1);
    // amount = 2*1 = 2; winner +2, discarder (seat 2) -2, seat 0 (dealer, not involved) unaffected.
    expect(next.scores).toEqual([0, 2, -2, 0]);
  });

  it("scores a self-drawn All Triplets hand as Double-Limit (4x), not merely Hard", () => {
    const allTriplets = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    const state = makeState([allTriplets, empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    // amount = 2*4 = 8; zimo: winner +24, others -8 each.
    expect(next.scores).toEqual([24, -8, -8, -8]);
  });

  it("scores Hard 8 Pairs (no wildcards) as Double-Limit (4x)", () => {
    // Only one triplet is possible, so the hand cannot also be five melds and a pair.
    const eightPairs = parseHand("dong dong nan nan xi xi bei bei zhong zhong fa fa 1o 1o 1t 1t 1t");
    const state = makeState([eightPairs, empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    expect(next.scores).toEqual([24, -8, -8, -8]);
  });

  it("scores a claimed Soft 8 Pairs (wildcard used) as 1x", () => {
    const eightPairs = parseHand("1w 1w 2w 2w 3w 3w 4w 4w 5w 5w 6w 6w 7w 8w 8w 8w");
    const state = makeState([empty(), eightPairs, empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 1, type: "hu", tile: joker, discarder: 2 },
    });
    const next = nextHandConfig(state, 1);
    expect(next.scores).toEqual([0, 2, -2, 0]);
  });

  it("scores Heavenly Hand as Double-Limit (4x) regardless of shape", () => {
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
      win: { seat: 0, type: "zimo", heavenly: true },
    });
    const next = nextHandConfig(state, 1);
    expect(next.scores).toEqual([24, -8, -8, -8]);
  });

  it("does not retain the dealer on an exhaustive draw if any gang was exposed this hand", () => {
    const w5 = parseTile("5w");
    const gangPlayer = makePlayer(empty());
    gangPlayer.melds = [{ kind: "gang", tiles: [w5, w5, w5, w5], exposed: true }];
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), gangPlayer, makePlayer(empty()), makePlayer(empty())],
      phase: "draw-game",
      dealer: 0,
      dealerStreak: 3,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
    });
    const next = nextHandConfig(state, 1);
    expect(next.dealer).toBe(1); // nextSeat(0)
  });

  it("still retains the dealer on a gang-free exhaustive draw", () => {
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "draw-game",
      dealer: 0,
      dealerStreak: 3,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: scoringTiersRules },
    });
    const next = nextHandConfig(state, 1);
    expect(next.dealer).toBe(0);
  });

  it("retains the dealer on any exhaustive draw in the simplified baseline, gangs or not", () => {
    const w5 = parseTile("5w");
    const gangPlayer = makePlayer(empty());
    gangPlayer.melds = [{ kind: "gang", tiles: [w5, w5, w5, w5], exposed: true }];
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), gangPlayer, makePlayer(empty()), makePlayer(empty())],
      phase: "draw-game",
      dealer: 0,
      dealerStreak: 3,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: SIMPLIFIED_WENZHOU_RULES },
    });
    const next = nextHandConfig(state, 1);
    expect(next.dealer).toBe(0);
  });
});

describe("wenzhouSettlement", () => {
  const joker = parseTile("9o");
  const hand = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
  const allRules = { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true, caishenQian: true, maidiDingdi: true };

  it("breaks a won hand into its tier, payments, Caishen Qian and Dingdi", () => {
    const holder = makePlayer(empty());
    holder.concealed[joker] = 1;
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), makePlayer(hand()), makePlayer(empty()), holder],
      phase: "won", dealer: 0, dealerStreak: 1, discards: 5, ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: allRules, maidiActive: true, dingdiSeats: [1] },
      win: { seat: 1, type: "zimo" },
    });
    const settlement = wenzhouSettlement(state)!;
    expect(settlement.tier).toEqual({ name: "Hard", multiplier: 2, reason: "Self-draw" });
    expect(settlement.stake).toBe(4);
    expect(settlement.payments).toEqual([{ seat: 0, points: 8 }, { seat: 2, points: 8 }, { seat: 3, points: 8 }]);
    expect(settlement.caishen?.find((h) => h.seat === 3)?.jokers).toBe(1);
    expect(settlement.caishenPerJoker).toBe(4);
    expect(settlement.dingdi).toEqual([{ seat: 1, points: 2 }]);
    expect(nextHandConfig(state).scores).toEqual(settlement.deltas);
  });

  it("settles Caishen Qian after an exhaustive draw without a tier", () => {
    const holder = makePlayer(empty());
    holder.concealed[joker] = 2;
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), holder, makePlayer(empty()), makePlayer(empty())],
      phase: "draw-game", dealer: 0, dealerStreak: 1, ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: allRules },
    });
    const settlement = wenzhouSettlement(state)!;
    expect(settlement.tier).toBeNull();
    expect(settlement.payments).toEqual([]);
    expect(settlement.deltas).toEqual([-4, 12, -4, -4]);
  });

  it("is null without scoring tiers", () => {
    const state = makeState([empty(), hand(), empty(), empty()], {
      phase: "won", ruleset: "wenzhou", wenzhou: { jokerTile: joker }, win: { seat: 1, type: "zimo" },
    });
    expect(wenzhouSettlement(state)).toBeNull();
  });

  it("gives waits and zimo their tiers under scoring tiers", () => {
    const waiting = parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan");
    const state = makeState([waiting, empty(), empty(), empty()], {
      discards: 4, ruleset: "wenzhou", wenzhou: { jokerTile: joker, rules: allRules },
    });
    const nan = currentWaits(state, 0).find((wait) => wait.tile === parseTile("nan"))!;
    expect(nan.wenzhou).toMatchObject({ discardTier: { name: "Hard", reason: "No joker used" }, selfDrawTier: { name: "Hard" } });
    const drawn = { ...state, phase: "discard" as const, current: 0 as const, drewThisTurn: true, lastDraw: parseTile("nan") };
    drawn.players = drawn.players.map((p, seat) => (seat === 0 ? { ...p, concealed: hand() } : p));
    expect(currentZimoWenzhouTier(drawn, 0)).toMatchObject({ name: "Hard", reason: "Self-draw" });
  });
});

describe("wenzhou caishenQian", () => {
  const joker = parseTile("9o");
  const rules = { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true, caishenQian: true };
  const hardHand = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");

  it("pays each Caishen holder baseStake x held from every other seat", () => {
    const holder = makePlayer(empty());
    holder.concealed[joker] = 2;
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      players: [
        makePlayer(hardHand()),
        holder,
        makePlayer(empty()),
        makePlayer(empty()),
      ],
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: rules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    // Hand: baseStake 2 x Hard(2) = 4/seat, zimo -> [12,-4,-4,-4].
    // Caishen: seat 1 holds 2 jokers, payout = 2 * 2(baseStake) = 4 from
    // each other seat -> seat1 +12, seats 0/2/3 -4 each.
    expect(next.scores).toEqual([12 - 4, -4 + 12, -4 - 4, -4 - 4]);
  });

  it("doubles the Caishen payout on a Double-Limit win", () => {
    const allTriplets = parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    const holder = makePlayer(empty());
    holder.concealed[joker] = 1;
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(allTriplets), holder, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: rules },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    // Hand: Double-Limit(4) x baseStake(2) = 8/seat, zimo -> [24,-8,-8,-8].
    // Caishen: seat1 holds 1 joker, doubled on Double-Limit -> 1*2*2=4 from
    // each other seat -> seat1 +12, seats 0/2/3 -4 each.
    expect(next.scores).toEqual([24 - 4, -8 + 12, -8 - 4, -8 - 4]);
  });

  it("has no effect without scoringTiers, even if caishenQian is on", () => {
    const holder = makePlayer(empty());
    holder.concealed[joker] = 2;
    const state = makeState([hardHand(), empty(), empty(), empty()], {
      players: [makePlayer(hardHand()), holder, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: { ...SIMPLIFIED_WENZHOU_RULES, caishenQian: true } },
      win: { seat: 0, type: "zimo" },
    });
    const next = nextHandConfig(state, 1);
    expect(next.scores).toEqual([1, 0, 0, 0]); // flat win-count, Caishen Qian inert
  });

  it("pays out on an exhaustive draw too, never doubled", () => {
    const holder = makePlayer(empty());
    holder.concealed[joker] = 1;
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), holder, makePlayer(empty()), makePlayer(empty())],
      phase: "draw-game",
      dealer: 0,
      dealerStreak: 1,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: rules },
    });
    const next = nextHandConfig(state, 1);
    // baseStake 2, 1 joker held, never doubled on a draw -> payout 2 from
    // each other seat.
    expect(next.scores).toEqual([-2, 6, -2, -2]);
  });
});

describe("wenzhou maidiDingdi", () => {
  const maidiRules = { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true, maidiDingdi: true };

  it("starts the hand in the maidi phase, offering only the dealer a decision", () => {
    const game = createGame({ ruleset: "wenzhou", seed: 1, dealer: 1, wenzhouRules: maidiRules });
    expect(game.phase).toBe("maidi");
    expect(wz(game).maidiActive).toBeNull();
    expect(getLegalActions(game, 1)).toEqual([{ type: "maidi" }, { type: "skip-maidi" }]);
    expect(getLegalActions(game, 0)).toEqual([]);
    expect(getLegalActions(game, 2)).toEqual([]);
  });

  it("moves straight to the draw phase if the dealer skips", () => {
    const game = createGame({ ruleset: "wenzhou", seed: 1, dealer: 0, wenzhouRules: maidiRules });
    const after = applyAction(game, 0, { type: "skip-maidi" });
    expect(after.phase).toBe("draw");
    expect(wz(after).maidiActive).toBe(false);
  });

  it("offers every non-dealer a dingdi decision once the dealer raises, resolving once all three answer", () => {
    const game = createGame({ ruleset: "wenzhou", seed: 1, dealer: 0, wenzhouRules: maidiRules });
    let state = applyAction(game, 0, { type: "maidi" });
    expect(state.phase).toBe("maidi");
    expect(wz(state).maidiActive).toBe(true);
    expect(wz(state).dingdiPending.slice().sort()).toEqual([1, 2, 3]);
    expect(getLegalActions(state, 0)).toEqual([]);
    expect(getLegalActions(state, 1)).toEqual([{ type: "dingdi" }, { type: "skip-dingdi" }]);

    state = applyAction(state, 1, { type: "dingdi" });
    expect(state.phase).toBe("maidi");
    expect(wz(state).dingdiSeats).toEqual([1]);
    state = applyAction(state, 2, { type: "skip-dingdi" });
    expect(state.phase).toBe("maidi");
    state = applyAction(state, 3, { type: "dingdi" });
    expect(state.phase).toBe("draw");
    expect(wz(state).dingdiSeats.slice().sort()).toEqual([1, 3]);
  });

  it("skips the maidi phase entirely when the flag is off", () => {
    const game = createGame({ ruleset: "wenzhou", seed: 1, dealer: 0, wenzhouRules: SIMPLIFIED_WENZHOU_RULES });
    expect(game.phase).toBe("draw");
  });

  describe("settlement", () => {
    const joker = parseTile("9o");
    const hardHand = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");

    it("raises the base stake for the whole hand once the dealer takes Maidi", () => {
      const state = makeState([hardHand(), empty(), empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: maidiRules, maidiActive: true },
        win: { seat: 0, type: "zimo" },
      });
      const next = nextHandConfig(state, 1);
      // baseStake 2 + Maidi's own +2 step = 4, x Hard(2) = amount 8; zimo:
      // winner +24, others -8 each.
      expect(next.scores).toEqual([24, -8, -8, -8]);
    });

    it("leaves the base stake alone when Maidi was skipped", () => {
      const state = makeState([hardHand(), empty(), empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: maidiRules, maidiActive: false },
        win: { seat: 0, type: "zimo" },
      });
      const next = nextHandConfig(state, 1);
      expect(next.scores).toEqual([12, -4, -4, -4]); // plain baseStake 2 x Hard(2)
    });

    const claimantHand = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
    const winByClaimant = (dingdiSeats: Seat[]) => nextHandConfig(makeState([empty(), claimantHand(), empty(), empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 5,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: maidiRules, maidiActive: true, dingdiSeats },
      win: { seat: 1, type: "zimo" },
    }), 1).scores;

    // Hand: baseStake 4 (2 + Maidi step) x Hard(2) = amount 8; seat 1 self-draws -> +24, seats
    // 0/2/3 -8 each.
    it("pays a winning Dingdi seat one step from the dealer", () => {
      expect(winByClaimant([1, 2])).toEqual([-8 - 2, 24 + 2, -8, -8]);
    });

    it("voids Dingdi when a seat that did not counter wins", () => {
      expect(winByClaimant([2, 3])).toEqual([-8, 24, -8, -8]);
    });

    it("has each Dingdi seat pay the dealer one step when the dealer wins", () => {
      const state = makeState([hardHand(), empty(), empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: maidiRules, maidiActive: true, dingdiSeats: [1, 2] },
        win: { seat: 0, type: "zimo" },
      });
      expect(nextHandConfig(state, 1).scores).toEqual([24 + 4, -8 - 2, -8 - 2, -8]);
    });

    it("voids Dingdi on an exhaustive draw", () => {
      const state = makeState([empty(), empty(), empty(), empty()], {
        phase: "draw-game",
        dealer: 0,
        dealerStreak: 1,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: maidiRules, maidiActive: true, dingdiSeats: [1] },
      });
      const next = nextHandConfig(state, 1);
      expect(next.scores).toEqual([0, 0, 0, 0]);
    });
  });
});

describe("wenzhou sanBei", () => {
  const joker = parseTile("9o");
  const sanBeiRules = { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true, sanBei: true };

  it("gives the feeder a point for each peng the dealer claims", () => {
    // Fillers are discarded back after each claim without feeding the next peng.
    const dealerHand = parseHand("1w 1w 2w 2w 3w 3w 4o 5o 6o");
    const feederHand = parseHand("1w 2w 3w");
    let state = makeState([dealerHand, feederHand, empty(), empty()], {
      phase: "discard",
      current: 1,
      dealer: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: sanBeiRules },
    });
    const tiles = [parseTile("1w"), parseTile("2w"), parseTile("3w")];
    const fillers = [parseTile("4o"), parseTile("5o"), parseTile("6o")];
    for (let i = 0; i < 3; i++) {
      state = applyAction(state, 1, { type: "discard", tile: tiles[i]! });
      expect(state.openClaims).toContainEqual({ seat: 0, type: "peng" });
      state = applyAction(state, 0, { type: "claim", meld: [tiles[i]!, tiles[i]!, tiles[i]!] });
      expect(state.current).toBe(0);
      state = applyAction(state, 0, { type: "discard", tile: fillers[i]! });
      expect(state.openClaims).toEqual([]); // nobody else can claim a bare honor-suit filler
    }
    expect(state.current).toBe(1);
    expect(wz(state).sanBeiPoints).toEqual([0, 3, 0, 0]);
  });

  it("keeps points through unclaimed discards", () => {
    const dealerHand = parseHand("1w 1w 4o");
    const feederHand = parseHand("1w 2w");
    let state = makeState([dealerHand, feederHand, empty(), empty()], {
      phase: "discard",
      current: 1,
      dealer: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: sanBeiRules },
    });
    state = applyAction(state, 1, { type: "discard", tile: parseTile("1w") });
    state = applyAction(state, 0, { type: "claim", meld: [parseTile("1w"), parseTile("1w"), parseTile("1w")] });
    state = applyAction(state, 0, { type: "discard", tile: parseTile("4o") });
    state = applyAction(state, 1, { type: "discard", tile: parseTile("2w") });
    expect(state.openClaims).toEqual([]);
    expect(wz(state).sanBeiPoints).toEqual([0, 1, 0, 0]);
  });

  it("gives one point for a dealer chi and two for a dealer gang", () => {
    const base: Fixture = {
      phase: "discard",
      current: 3,
      dealer: 0,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: sanBeiRules },
    };
    const chiState = applyAction(
      makeState([parseHand("2w 3w 5o 6o"), empty(), empty(), parseHand("1w 7o")], base), 3, { type: "discard", tile: parseTile("1w") });
    const chi = applyAction(chiState, 0, { type: "claim", meld: [parseTile("1w"), parseTile("2w"), parseTile("3w")] });
    expect(wz(chi).sanBeiPoints).toEqual([0, 0, 0, 1]);

    const gangState = applyAction(
      makeState([parseHand("1w 1w 1w 5o 6o"), empty(), empty(), parseHand("1w 7o")], base), 3, { type: "discard", tile: parseTile("1w") });
    const gang = applyAction(gangState, 0, { type: "claim", meld: [parseTile("1w"), parseTile("1w"), parseTile("1w"), parseTile("1w")] });
    expect(wz(gang).sanBeiPoints).toEqual([0, 0, 0, 2]);
  });

  it("gives the original feeder a point when the dealer promotes the peng", () => {
    const fed: MeldedSet = { kind: "peng", tiles: [parseTile("1w"), parseTile("1w"), parseTile("1w")], exposed: true, claimedFrom: 2, claimedTile: parseTile("1w") };
    const state = makeState([parseHand("1w 5o 6o 7o 8o"), empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      dealer: 0,
      drewThisTurn: true,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: sanBeiRules, sanBeiPoints: [0, 0, 2, 0] },
    });
    state.players[0]!.melds.push(fed);
    const promoted = applyAction(state, 0, { type: "gang", tile: parseTile("1w"), added: true });
    expect(wz(promoted).sanBeiPoints).toEqual([0, 0, 3, 0]);
  });

  describe("settlement", () => {
    const hardHand = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");

    it("makes the San Bei seat cover a dealer self-draw", () => {
      const state = makeState([hardHand(), empty(), empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: sanBeiRules, sanBeiPoints: [0, 3, 0, 0] },
        win: { seat: 0, type: "zimo" },
      });
      // Base stake 2 x Hard 2 = 4 from each of three seats, all paid by seat 1.
      expect(nextHandConfig(state, 1).scores).toEqual([12, -12, 0, 0]);
    });

    it("makes the San Bei seat cover a dealer discard win instead of the discarder", () => {
      const before = hardHand();
      before[parseTile("nan")]!--;
      const state = makeState([before, empty(), empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: sanBeiRules, sanBeiPoints: [0, 3, 0, 0] },
        win: { seat: 0, type: "hu", tile: parseTile("nan"), discarder: 2 },
      });
      expect(nextHandConfig(state, 1).scores).toEqual([4, -4, 0, 0]);
    });

    it("splits the payment equally between two San Bei seats", () => {
      const state = makeState([hardHand(), empty(), empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: sanBeiRules, sanBeiPoints: [0, 3, 4, 0] },
        win: { seat: 0, type: "zimo" },
      });
      expect(nextHandConfig(state, 1).scores).toEqual([12, -6, -6, 0]);
    });

    it("does not override settlement when the dealer isn't the winner", () => {
      const claimant = parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");
      const state = makeState([empty(), claimant, empty(), empty()], {
        phase: "won",
        dealer: 0,
        dealerStreak: 1,
        discards: 5,
        ruleset: "wenzhou",
        wenzhou: { jokerTile: joker, rules: sanBeiRules, sanBeiPoints: [0, 0, 3, 0] },
        win: { seat: 1, type: "zimo" },
      });
      const next = nextHandConfig(state, 1);
      expect(next.scores).toEqual([-4, 12, -4, -4]); // ordinary zimo split
    });
  });
});

describe("currentHandFan", () => {
  // `discards: 4` keeps these constructed states clear of Heavenly and Earthly Hand.
  it("previews the fan a self-drawn win would score right now", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 4w 5w 6w 7w 8w 9w 9w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    expect(currentHandFan(state, 0, true)).toBe(9); // All One Suit(7) + Fully Concealed(1) + Zimo(1)
    expect(currentHandFan(state, 0, false)).toBe(8); // no Zimo bonus without a self-draw
  });

  it("is null when the hand isn't actually complete", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 4w 5w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    expect(currentHandFan(state, 0, true)).toBeNull();
  });

  it("is null outside Hong Kong", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 4w 5w 6w 7w 8w 9w 9w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4, ruleset: "wenzhou" });
    expect(currentHandFan(state, 0, true)).toBeNull();
  });
});

describe("waitsAfterDiscard", () => {
  it("lists the completing tiles, remaining copies, and fan after a tenpai discard", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w 9w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    const nine = parseTile("9w");
    const five = parseTile("5w");
    const eight = parseTile("8w");

    const waits = waitsAfterDiscard(state, 0, nine);
    expect(waits.map((w) => w.tile).sort((a, b) => a - b)).toEqual([five, eight].sort((a, b) => a - b));
    for (const wait of waits) {
      expect(wait.remaining).toBe(4);
      expect(wait.fan).toBe(9); // All One Suit(7) + Fully Concealed(1) + All Chi(1), claimed
    }
  });

  it("subtracts copies already visible in discards and melds", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w 9w");
    const state = makeState([hand, empty(), empty(), empty()], {
      discards: 4,
      players: [
        { concealed: hand, melds: [], discards: [], flowers: [] },
        { concealed: empty(), melds: [], discards: [parseTile("5w")], flowers: [] },
        { concealed: empty(), melds: [], discards: [], flowers: [] },
        { concealed: empty(), melds: [], discards: [], flowers: [] },
      ],
    });
    const waits = waitsAfterDiscard(state, 0, parseTile("9w"));
    const five = waits.find((w) => w.tile === parseTile("5w"))!;
    expect(five.remaining).toBe(3);
  });

  it("is empty when the discard doesn't reach tenpai", () => {
    const hand = parseHand("1w 2w 4w 5w 7w 8w dong nan xi bei zhong fa bai");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    expect(waitsAfterDiscard(state, 0, parseTile("1w"))).toEqual([]);
  });

  it("is empty for a Wenzhou hand with too few tiles", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w 9w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4, ruleset: "wenzhou" });
    expect(waitsAfterDiscard(state, 0, parseTile("9w"))).toEqual([]);
  });
});

describe("currentWaits", () => {
  it("lists the completing tiles, remaining copies, and fan for a hand already in tenpai", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    const five = parseTile("5w");
    const eight = parseTile("8w");

    const waits = currentWaits(state, 0);
    expect(waits.map((w) => w.tile).sort((a, b) => a - b)).toEqual([five, eight].sort((a, b) => a - b));
    for (const wait of waits) {
      expect(wait.remaining).toBe(4);
      expect(wait.fan).toBe(9); // All One Suit(7) + Fully Concealed(1) + All Chi(1), claimed
      expect(wait.entries.map((e) => e.name).sort()).toEqual(["All Chi", "All One Suit", "Fully Concealed Hand"]);
    }
  });

  it("is empty when not already in tenpai", () => {
    const hand = parseHand("1w 2w 4w 5w 7w 8w dong nan xi bei zhong fa bai");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    expect(currentWaits(state, 0)).toEqual([]);
  });

  it("is empty for a Wenzhou hand with too few tiles", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4, ruleset: "wenzhou" });
    expect(currentWaits(state, 0)).toEqual([]);
  });
});

describe("bestReachableWait", () => {
  it("has a null discard when the hand is already tenpai as held", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    const best = bestReachableWait(state, 0);
    expect(best?.discard).toBeNull();
    expect(best?.wait.fan).toBe(9); // All One Suit(7) + Fully Concealed(1) + All Chi(1), claimed
  });

  it("finds a discard reaching the best tenpai, from a 14-tile hand", () => {
    // Several discards tie at 9 fan, so only the fan and that the chosen discard reaches it are fixed.
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w 9w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    const best = bestReachableWait(state, 0);
    expect(best?.discard).not.toBeNull();
    expect(best?.wait.fan).toBe(9);
    const waits = waitsAfterDiscard(state, 0, best!.discard!);
    expect(waits.find((w) => w.tile === best!.wait.tile)?.fan).toBe(9);
  });

  it("is null when no single discard reaches tenpai", () => {
    const hand = parseHand("1w 2w 4w 5w 7w 8w 9w dong nan xi bei zhong fa bai");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4 });
    expect(bestReachableWait(state, 0)).toBeNull();
  });

  it("is null in Wenzhou", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 6w 7w 9w");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4, ruleset: "wenzhou" });
    expect(bestReachableWait(state, 0)).toBeNull();
  });

  it("ranks MCR waits by self-draw points and keeps their patterns", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 2t 3t 4t 5o");
    const state = makeState([hand, empty(), empty(), empty()], { discards: 4, ruleset: "mcr" });
    const best = bestReachableWait(state, 0)!;
    expect(best.discard).toBeNull();
    expect(best.wait.tile).toBe(parseTile("5o"));
    expect(best.wait.mcr!.selfDrawPoints).toBeGreaterThan(best.wait.mcr!.discardPoints);
    expect(best.wait.mcr!.selfDrawEntries.map((e) => e.name)).toContain("Pure Straight");
  });
});

describe("lockedInMcrPoints", () => {
  it("counts honor pengs and gang combinations the declared melds guarantee", () => {
    const tile = (name: string) => parseTile(name);
    const melds = [
      { kind: "peng" as const, tiles: [tile("zhong"), tile("zhong"), tile("zhong")], exposed: true },
      { kind: "gang" as const, tiles: Array(4).fill(tile("dong")), exposed: true },
      { kind: "gang" as const, tiles: Array(4).fill(tile("9t")), exposed: false },
      { kind: "chi" as const, tiles: [tile("1w"), tile("2w"), tile("3w")], exposed: true },
    ];
    const locked = lockedInMcrPoints(melds, "dong", "nan");
    expect(locked.entries.map((e) => [e.name, e.points])).toEqual([
      ["Dragon Peng", 2], ["Seat Wind", 2], ["Peng of Terminals or Honors", 1], ["Concealed and Melded Gang", 6],
    ]);
    expect(locked.points).toBe(11);
  });
});

describe("Wenzhou completion hints", () => {
  function readyState(extra = "") {
    const hand = parseHand(`1w 2w 3w 4w 5w 6w 1t 2t 3t 4t 5t 6t 7o 8o 9o dong ${extra}`);
    return makeState([hand, empty(), empty(), empty()], {
      ruleset: "wenzhou",
      discards: 4,
      wenzhou: { jokerTile: parseTile("fa") },
    });
  }

  it("finds natural and joker waits without fan", () => {
    const waits = currentWaits(readyState(), 0);
    expect(waits.map(wait => wait.tile)).toEqual([parseTile("dong"), parseTile("fa")]);
    expect(waits.map(wait => wait.remaining)).toEqual([3, 3]);
    expect(waits.every(wait => wait.fan === null && wait.entries.length === 0)).toBe(true);
  });

  it("finds waits after discarding and keeps discarded copies visible", () => {
    const state = readyState("dong");
    const before = Array.from(state.players[0]!.concealed);
    const waits = waitsAfterDiscard(state, 0, parseTile("dong"));
    expect(waits.find(wait => wait.tile === parseTile("dong"))?.remaining).toBe(2);
    expect(Array.from(state.players[0]!.concealed)).toEqual(before);
  });

  it("counts public tiles but does not inspect opponents' concealed hands", () => {
    const state = readyState();
    state.players[1]!.discards = [parseTile("dong")];
    state.players[2]!.concealed[parseTile("dong")] = 2;
    expect(currentWaits(state, 0).find(wait => wait.tile === parseTile("dong"))?.remaining).toBe(2);
  });

  it("counts only the face-up tiles of an opponent's concealed gang", () => {
    const state = readyState();
    const dong = parseTile("dong");
    const fa = parseTile("fa");
    state.players[1]!.melds = [{ kind: "gang", tiles: [dong, fa, dong, fa], exposed: false }];
    expect(currentWaits(state, 0).find(wait => wait.tile === dong)?.remaining).toBe(2);
  });

  it("uses White Dragon as the revealed identity, not an extra joker", () => {
    const state = readyState();
    state.players[0]!.concealed[parseTile("dong")] = 0;
    state.players[0]!.concealed[parseTile("bai")] = 1;
    const waits = currentWaits(state, 0);
    expect(waits.map(wait => wait.tile)).toEqual([parseTile("fa"), parseTile("bai")]);
  });
});


describe("fixed meld scoring across game paths", () => {
  it("keeps hints, minimum fan, and settlement consistent with the declared chi", () => {
    const state = makeState([empty(), parseHand("3w 4w 5w 3w 4w 5w dong dong dong bei"), empty(), empty()], {
      prevalentWind: "bei",
      discards: 4,
      current: 0,
      phase: "discard",
      hongKong: { minFan: 4 },
    });
    state.players[0]!.concealed[parseTile("bei")] = 1;
    state.players[1]!.melds = [{ kind: "chi", tiles: ["3w", "4w", "5w"].map(parseTile), exposed: true }];
    expect(currentWaits(state, 1).find(wait => wait.tile === parseTile("bei"))?.fan).toBe(3);
    const rejected = applyAction(state, 0, { type: "discard", tile: parseTile("bei") });
    expect(rejected.openClaims).not.toContainEqual({ seat: 1, type: "hu" });
    const accepted = applyAction(withMinFan(state, 3), 0, { type: "discard", tile: parseTile("bei") });
    expect(accepted.openClaims).toContainEqual({ seat: 1, type: "hu" });
    const won = applyAction(accepted, 1, { type: "claim", meld: [] });
    expect(scoreWinner(won)?.fan).toBe(3);
    expect(hongKongSettlement(won)?.base).toBe(8);
  });

  it("offers Thirteen Orphans through the same eligibility path as scoring", () => {
    const hand = parseHand("1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa bai 1w");
    const state = makeState([hand, empty(), empty(), empty()], { phase: "discard", current: 0, drewThisTurn: true, discards: 4, hongKong: { minFan: 10 } });
    expect(hasHongKongWinShape(state.players[0]!)).toBe(true);
    expect(getLegalActions(state, 0)).toContainEqual({ type: "zimo" });
    expect(scoreWinner(applyAction(state, 0, { type: "zimo" }))?.entries).toMatchObject([{ name: "Thirteen Orphans", fan: "limit" }]);
  });
});

describe("claim resolution", () => {
  // Seat 2 can hu, seat 3 can peng and seat 1 can chi the discarded 5w.
  function contested(): GameState {
    const state = makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5t"),
      parseHand("3w 4w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o"),
      parseHand("1t 1t 1t 2t 3t 4t 5t 6t 7t 8t 8t 8t 5w"),
      parseHand("5w 5w 2o 4o 6o 8o 1t 3t 9t dong nan xi bei"),
    ], { phase: "discard", current: 0 });
    return applyAction(state, 0, { type: "discard", tile: parseTile("5w") });
  }
  const five = parseTile("5w");

  it("keeps a provisional peng when the chi seat is still undecided", () => {
    const open = contested();
    expect(open.openClaims).toEqual([{ seat: 2, type: "hu" }, { seat: 3, type: "peng" }, { seat: 1, type: "chi" }]);
    const peng = applyAction(open, 3, { type: "claim", meld: [five, five, five] });
    expect(peng.provisionalClaim).toEqual({ seat: 3, type: "peng" });
    expect(peng.openClaims).toEqual([{ seat: 2, type: "hu" }]);
    expect(getLegalActions(peng, 1)).toEqual([]);
    const resolved = applyAction(peng, 2, { type: "pass" });
    expect(resolved.players[3]!.melds).toMatchObject([{ kind: "peng", tiles: [five, five, five] }]);
    expect(resolved.players[1]!.melds).toEqual([]);
  });

  it("lets a later peng replace a provisional chi", () => {
    const chi = applyAction(contested(), 1, { type: "claim", meld: [parseTile("3w"), parseTile("4w"), five] });
    expect(chi.provisionalClaim).toEqual({ seat: 1, type: "chi" });
    const peng = applyAction(chi, 3, { type: "claim", meld: [five, five, five] });
    expect(peng.provisionalClaim).toEqual({ seat: 3, type: "peng" });
    const resolved = applyAction(peng, 2, { type: "pass" });
    expect(resolved.current).toBe(3);
    expect(resolved.players[1]!.melds).toEqual([]);
  });

  it("offers a peng alongside the gang to a seat holding three copies", () => {
    const state = makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5t 5t"),
      parseHand("5w 5w 5w 2t 3t 4t 6t 7t 8t 9t 1o 2o 3o"),
      empty(),
      empty(),
    ], { phase: "discard", current: 0 });
    const open = applyAction(state, 0, { type: "discard", tile: five });
    expect(open.openClaims).toEqual([{ seat: 1, type: "gang" }]);
    expect(getLegalActions(open, 1)).toEqual([
      { type: "claim", meld: [five, five, five, five] },
      { type: "claim", meld: [five, five, five] },
      { type: "pass" },
    ]);
    const peng = applyAction(open, 1, { type: "claim", meld: [five, five, five] });
    expect(peng.players[1]!.concealed[five]).toBe(1);
  });
});

describe("gang availability", () => {
  const exhausted = { wallIndex: 144 } as const;

  it("offers no gang claim without a replacement tile", () => {
    const state = makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5t 5t"),
      parseHand("5w 5w 5w 2t 3t 4t 6t 7t 8t 9t 1o 2o 3o"),
      empty(),
      empty(),
    ], { phase: "discard", current: 0, ...exhausted });
    const open = applyAction(state, 0, { type: "discard", tile: parseTile("5w") });
    expect(open.openClaims).toEqual([{ seat: 1, type: "peng" }]);
  });

  it("offers no self-declared gang without a replacement tile", () => {
    const state = makeState([parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w"), empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      ...exhausted,
    });
    expect(getLegalActions(state, 0).some((a) => a.type === "gang")).toBe(false);
  });

  it("offers no self-declared gang right after a claim", () => {
    const state = makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5t 5t"),
      parseHand("5w 5w 9t 9t 9t 9t 2t 3t 4t 1o 2o 3o dong"),
      empty(),
      empty(),
    ], { phase: "discard", current: 0 });
    const open = applyAction(state, 0, { type: "discard", tile: parseTile("5w") });
    const peng = applyAction(open, 1, { type: "claim", meld: [parseTile("5w"), parseTile("5w"), parseTile("5w")] });
    expect(peng.phase).toBe("discard");
    expect(getLegalActions(peng, 1).some((a) => a.type === "gang")).toBe(false);
  });

  it("offers no Wenzhou gang claim without a replacement tile", () => {
    const joker = parseTile("9o");
    const state = makeState([
      parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 2o 3o 4o 5o 6o 7o 8o"),
      parseHand("5w 5w 5w 2t 3t 4t 6t 7t 8t 1t 1t 2o 3o 4o dong nan"),
      empty(),
      empty(),
    ], { phase: "discard", current: 0, ruleset: "wenzhou", wall: buildFullWall(false), wallIndex: 135, wenzhou: { jokerTile: joker, rules: SIMPLIFIED_WENZHOU_RULES } });
    const open = applyAction(state, 0, { type: "discard", tile: parseTile("5w") });
    expect(open.openClaims).toEqual([{ seat: 1, type: "peng" }]);
    expect(getLegalActions(open, 1).filter((a) => a.type === "claim")).toEqual([
      { type: "claim", meld: [parseTile("5w"), parseTile("5w"), parseTile("5w")] },
    ]);
  });
});

describe("Wenzhou wall", () => {
  const joker = parseTile("9o");
  function wallWithMarkers(): TileId[] {
    const wall = buildFullWall(false);
    wall[wall.length - 1] = joker;
    wall[wall.length - 2] = parseTile("dong");
    wall[wall.length - 1 - WENZHOU_DEAD_WALL_SIZE] = parseTile("nan");
    return wall;
  }
  function gangState(rules: WenzhouRules): GameState {
    return makeState([parseHand("1w 1w 1w 1w 2t 3t 4t 5t 6t 7t 8t 9t xi xi bei bei zhong"), empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      ruleset: "wenzhou",
      wall: wallWithMarkers(),
      wallIndex: 70,
      wenzhou: { jokerTile: joker, rules: rules },
    });
  }
  const gang = { type: "gang", tile: parseTile("1w"), added: false } as const;

  it("deals without flowers even when a configuration requests them", () => {
    expect(createGame({ ruleset: "wenzhou", useFlowers: true, seed: 3 }).wall).toHaveLength(136);
    expect(createGame({ ruleset: "mcr", useFlowers: false, seed: 3 }).wall).toHaveLength(144);
  });

  it("keeps the face-up joker indicator out of replacement draws", () => {
    const state = gangState(SIMPLIFIED_WENZHOU_RULES);
    expect(tilesRemaining(state)).toBe(136 - 1 - 70);
    expect(applyAction(state, 0, gang).lastDraw).toBe(parseTile("dong"));
  });

  it("takes replacements from outside the dead wall", () => {
    const state = gangState(withRule("deadWall"));
    expect(applyAction(state, 0, gang).lastDraw).toBe(parseTile("nan"));
  });
});

describe("Wenzhou special wins", () => {
  const joker = parseTile("9o");
  const complete = () => parseHand("1w 2w 3w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan");

  it("recognizes a non-dealer's first-turn self-draw as Earthly Hand", () => {
    const state = makeState([empty(), empty(), complete(), empty()], {
      phase: "discard",
      current: 2,
      dealer: 0,
      drewThisTurn: true,
      discards: 2,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: SIMPLIFIED_WENZHOU_RULES },
    });
    state.players[0]!.discards = [parseTile("bei")];
    state.players[1]!.discards = [parseTile("xi")];
    expect(applyAction(state, 2, { type: "zimo" }).win?.earthly).toBe(true);

    state.players[1]!.melds = [{ kind: "peng", tiles: [parseTile("xi"), parseTile("xi"), parseTile("xi")], exposed: true }];
    expect(applyAction(state, 2, { type: "zimo" }).win?.earthly).toBe(false);
  });

  it("scores a self-drawn All Triplets as Double-Limit", () => {
    const state = makeState([empty(), empty(), parseHand("1w 1w 1w 2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan nan"), empty()], {
      phase: "won", win: { seat: 2, type: "zimo", tile: parseTile("nan") }, dealer: 0, dealerStreak: 1, discards: 9,
      ruleset: "wenzhou", wenzhou: { jokerTile: joker, rules: { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true } },
    });
    // Base stake 2 x Double-Limit 4 from each opponent.
    expect(nextHandConfig(state, 1).scores).toEqual([-8, -8, 24, -8]);
  });

  it("scores a joker spent in an exposed meld as Soft", () => {
    const concealed = parseHand("2t 2t 2t dong dong dong 5o 5o 5o zhong zhong zhong nan");
    const state = makeState([empty(), empty(), concealed, empty()], {
      phase: "won",
      dealer: 0,
      dealerStreak: 1,
      discards: 9,
      ruleset: "wenzhou",
      wenzhou: { jokerTile: joker, rules: { ...SIMPLIFIED_WENZHOU_RULES, scoringTiers: true } },
      win: { seat: 2, type: "hu", tile: parseTile("nan"), discarder: 1 },
    });
    state.players[2]!.melds = [{ kind: "peng", tiles: [parseTile("1w"), parseTile("1w"), joker], exposed: true }];
    expect(nextHandConfig(state, 1).scores).toEqual([0, -2, 2, 0]);
  });
});

describe("Hong Kong flower win", () => {
  it("is offered only when its three fan meet the minimum", () => {
    const state = makeState([parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5t 5t"), empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      drewThisTurn: true,
      hongKong: { minFan: 4 },
    });
    state.players[0]!.flowers = [34, 35, 36, 37, 38, 39, 40];
    expect(getLegalActions(state, 0)).not.toContainEqual({ type: "flower-win" });
    expect(getLegalActions(withMinFan(state, 3), 0)).toContainEqual({ type: "flower-win" });
  });

  it("wins at once for a seat dealt all eight flowers", () => {
    const wall = buildFullWall(true);
    const flowers = wall.filter((tile) => tile >= 34);
    const rest = wall.filter((tile) => tile < 34);
    const game = createGame({ ruleset: "hongkong", wall: [...flowers, ...rest] });
    expect(game.phase).toBe("won");
    expect(game.win).toMatchObject({ seat: 0, eightImmortals: true });
  });

  it("scores Eight Immortals at 8 fan, paid as a self-draw", () => {
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "won",
      dealer: 1,
      win: { seat: 0, type: "zimo", tile: null, eightImmortals: true },
    });
    state.players[0]!.flowers = [34, 35, 36, 37, 38, 39, 40, 41];
    expect(scoreWinner(state)).toMatchObject({ fan: 8, entries: [{ name: "Eight Immortals", fan: 8 }] });
    expect(hongKongSettlement(state)!.deltas).toEqual([768, -256, -256, -256]);
  });
});
