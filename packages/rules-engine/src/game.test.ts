import { describe, expect, it } from "vitest";
import { parseHand, parseTile, buildFullWall, TILE_TYPE_COUNT, type TileId } from "./tiles.js";
import {
  Action,
  GameState,
  MeldedSet,
  PlayerState,
  applyAction,
  canWin,
  createGame,
  fanToPoints,
  fullHandCounts,
  getLegalActions,
  nextHandConfig,
  possibleChis,
  scoreWinner,
  settleScore,
  tilesRemaining,
} from "./game.js";

function makePlayer(concealed: Uint8Array): PlayerState {
  return { concealed, melds: [], discards: [], flowers: [] };
}

function testWall(): TileId[] {
  const wall = buildFullWall();
  const flowers = wall.splice(136);
  return [...flowers, ...wall];
}

function makeState(
  concealed: Uint8Array[],
  opts: Partial<GameState> = {},
): GameState {
  return {
    wall: testWall(),
    wallIndex: 0,
    replacementDraws: 0,
    gangStreak: 0,
    discards: 0,
    wallExhausted: false,
    players: concealed.map(makePlayer),
    dealer: 0,
    prevalentWind: "dong",
    current: 0,
    phase: "draw",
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
    consecutiveDealerBonus: false,
    ruleset: "hongkong",
    jokerTile: null,
    ...opts,
  };
}

function empty(): Uint8Array {
  return new Uint8Array(TILE_TYPE_COUNT);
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
    expect(game.wallIndex).toBeGreaterThanOrEqual(52);
    expect(tilesRemaining(game)).toBe(144 - game.wallIndex);
  });

  it("is deterministic given a seed", () => {
    const a = createGame({ seed: 7 });
    const b = createGame({ seed: 7 });
    expect(a.wall).toEqual(b.wall);
  });
});

describe("draw / discard cycle", () => {
  it("draw moves the current player to discard phase with 14 tiles", () => {
    const game = createGame({ seed: 1 });
    const after = applyAction(game, 0, { type: "draw" });
    expect(after.phase).toBe("discard");
    expect(after.allowSelfDrawWin).toBe(true);
    expect(after.lastDraw).not.toBeNull();
    const total = fullHandCounts(after.players[0]!).reduce((a, b) => a + b, 0);
    expect(total).toBe(14);
  });

  it("discard advances to the next seat in draw phase", () => {
    const game = createGame({ seed: 1 });
    const drawn = applyAction(game, 0, { type: "draw" });
    const tile = getLegalActions(drawn, 0).find(
      (a): a is Extract<Action, { type: "discard" }> => a.type === "discard",
    )!.tile;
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
    expect(claimed.players[1]!.melds).toEqual([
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
    expect(claimed.players[1]!.melds).toEqual([
      { kind: "chi", tiles: [parseTile("3w"), parseTile("4w"), five], exposed: true },
    ]);
  });

  it("does not chi off an honor tile", () => {
    expect(possibleChis(makePlayer(parseHand("dong dong dong")), parseTile("dong"))).toEqual([]);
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
    expect(canWin(state.players[1]!, nine)).toBe(true);

    const after = applyAction(state, 0, { type: "discard", tile: nine });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const claimed = applyAction(after, 1, { type: "claim", meld: [nine, nine, nine] });
    expect(claimed.phase).toBe("won");
    expect(claimed.winner).toBe(1);
    expect(claimed.winnerType).toBe("hu");
    expect(claimed.winningTile).toBe(nine);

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
    expect(canWin(player, parseTile("6w"))).toBe(false);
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
    expect(canWin(state.players[1]!, five)).toBe(true);
    expect(state.players[2]!.concealed[five]).toBe(2);

    const after = applyAction(state, 0, { type: "discard", tile: five });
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

    const afterPass = applyAction(after, 1, { type: "pass" });
    expect(afterPass.openClaims).toEqual([{ seat: 2, type: "peng" }]);
    const claimAction = getLegalActions(afterPass, 2).find((a) => a.type === "claim")!;
    const claimed = applyAction(afterPass, 2, claimAction);
    expect(claimed.players[2]!.melds).toEqual([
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
      allowSelfDrawWin: true,
      lastDraw: parseTile("9w"),
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(true);

    const after = applyAction(state, 0, { type: "zimo" });
    expect(after.phase).toBe("won");
    expect(after.winner).toBe(0);
    expect(after.winnerType).toBe("zimo");
  });

  it("does not offer zimo after a claim (must discard instead)", () => {
    const full = parseHand(
      "1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w",
    );
    const state = makeState([full, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: false,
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

  function withPlayers(players: PlayerState[], opts: Partial<GameState> = {}): GameState {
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
      allowSelfDrawWin: true,
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && !a.added)!;
    expect(gang).toEqual({ type: "gang", tile: w1, added: false });

    const after = applyAction(state, 0, gang);
    expect(after.players[0]!.melds).toEqual([
      { kind: "gang", tiles: [w1, w1, w1, w1], exposed: false },
    ]);
    expect(after.players[0]!.concealed[w1]).toBe(0);
    expect(after.replacementDraws).toBe(1);
    expect(after.gangStreak).toBe(1);
    expect(after.phase).toBe("discard");
    expect(after.allowSelfDrawWin).toBe(true);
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
      current: 0,
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    expect(gang).toEqual({ type: "gang", tile: w9, added: true });

    const after = applyAction(state, 0, gang);
    expect(after.players[0]!.melds).toEqual([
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
      current: 0,
    });
    const gang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    const after = applyAction(state, 0, gang);

    expect(after.phase).toBe("claim");
    expect(after.pendingGang).toEqual({ seat: 0, tile: w9, addedTile: w9 });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(after, 1, { type: "claim", meld: [w9, w9, w9] });
    expect(won.phase).toBe("won");
    expect(won.winner).toBe(1);
    expect(won.robbingGang).toBe(true);

    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Robbing the Kong");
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
      current: 0,
      minFan: 99,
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
    expect(claimed.players[1]!.melds).toEqual([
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
      allowSelfDrawWin: true,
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
    expect(afterKong.allowSelfDrawWin).toBe(true);
    expect(canWin(afterKong.players[0]!)).toBe(true);

    const won = applyAction(afterKong, 0, { type: "zimo" });
    expect(won.winByGang).toBe(true);
    expect(won.winByDoubleGang).toBe(false);
    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Win by Kong");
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
      allowSelfDrawWin: true,
    });

    const afterGang = applyAction(state, 0, { type: "gang", tile: parseTile("1w"), added: false });
    expect(afterGang.dealerKongedBeforeFirstDiscard).toBe(true);

    const afterDiscard = applyAction(afterGang, 0, { type: "discard", tile: parseTile("9w") });
    expect(afterDiscard.discards).toBe(1);
    expect(afterDiscard.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(afterDiscard, 1, { type: "claim", meld: [parseTile("9w"), parseTile("9w"), parseTile("9w")] });
    expect(won.winner).toBe(1);
    expect(won.earthlyHand).toBe(false);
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
      allowSelfDrawWin: true,
    });

    const afterDiscard = applyAction(state, 0, { type: "discard", tile: parseTile("9w") });
    expect(afterDiscard.discards).toBe(1);
    expect(afterDiscard.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(afterDiscard, 1, { type: "claim", meld: [parseTile("9w"), parseTile("9w"), parseTile("9w")] });
    expect(won.winner).toBe(1);
    expect(won.earthlyHand).toBe(true);
  });
});

describe("consecutive dealer bonus", () => {
  it("adds +1 fan per prior consecutive dealer retention when enabled", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      winner: 0,
      winnerType: "zimo",
      dealer: 0,
      dealerStreak: 3,
      consecutiveDealerBonus: true,
    });
    const score = scoreWinner(state)!;
    const entry = score.entries.find((e) => e.name === "Consecutive Dealer");
    expect(entry).toEqual({ name: "Consecutive Dealer", fan: 2 });
  });

  it("adds no bonus entry when the option is off", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      winner: 0,
      winnerType: "zimo",
      dealer: 0,
      dealerStreak: 3,
      consecutiveDealerBonus: false,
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
    expect(fanToPoints("limit")).toBe(256);
    expect(fanToPoints(0)).toBe(1);
    expect(fanToPoints(3)).toBe(8);
    expect(fanToPoints(9)).toBe(256);
  });

  it("settles a self-draw win: all three pay, dealer pays double", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      winner: 1,
      winnerType: "zimo",
      dealer: 0,
    });
    const s = settleScore(state)!;
    expect(s.fan).toBe(3);
    expect(s.deltas).toEqual([-16, 32, -8, -8]);
  });

  it("settles a discard win: only the discarder pays, doubled if dealer", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      winner: 1,
      winnerType: "hu",
      dealer: 0,
      discarderSeat: 0,
      winningTile: parseTile("dong"),
    });
    const s = settleScore(state)!;
    expect(s.fan).toBe(2);
    expect(s.deltas).toEqual([-8, 8, 0, 0]);
  });

  it("passes the deal to the fixed next seat when a non-dealer wins, and carries scores", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), winner, makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      winner: 1,
      winnerType: "zimo",
      dealer: 0,
      scores: [10, 20, 30, 40],
    });
    const next = nextHandConfig(state, 5);
    expect(next.dealer).toBe(1);
    expect(next.scores).toEqual([10 - 16, 20 + 32, 30 - 8, 40 - 8]);
    expect(next.roundNumber).toBe(2);
  });

  it("passes the deal to the fixed next seat, not to the winner, when they differ", () => {
    // Dealer is seat 0; seat 2 wins (not the seat that would be next in turn
    // order). The deal must still go to seat 1 (nextSeat(0)), not to seat 2.
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [makePlayer(empty()), makePlayer(empty()), winner, makePlayer(empty())],
      phase: "won",
      winner: 2,
      winnerType: "zimo",
      dealer: 0,
    });
    const next = nextHandConfig(state, 5);
    expect(next.dealer).toBe(1);
  });

  it("keeps the same dealer when the dealer wins", () => {
    const winner = makePlayer(parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2w 3w 4w dong dong"));
    const state = makeState([empty(), empty(), empty(), empty()], {
      players: [winner, makePlayer(empty()), makePlayer(empty()), makePlayer(empty())],
      phase: "won",
      winner: 0,
      winnerType: "zimo",
      dealer: 0,
      dealerStreak: 1,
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
      winner: 1,
      winnerType: "zimo",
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
      winner: 0,
      winnerType: "zimo",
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
    const winning = parseHand("1w 2w 3w 4w 5w 6w 7t 7t 7t 8t 8t 8t 9o 9o");

    const noMin = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      minFan: 0,
      discards: 1,
    });
    expect(getLegalActions(noMin, 0).some((a) => a.type === "zimo")).toBe(true);

    const withMin = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      minFan: 3,
      discards: 1,
    });
    expect(getLegalActions(withMin, 0).some((a) => a.type === "zimo")).toBe(false);
  });

  it("counts the no-flowers bonus toward the minimum fan", () => {
    const winning = parseHand("1w 2w 3w 4w 5w 6w 7t 7t 7t 8t 8t 8t 9o 9o");
    const state = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      minFan: 3,
      discards: 1,
      noFlowersBonus: true,
    });
    expect(getLegalActions(state, 0).some((a) => a.type === "zimo")).toBe(true);
  });
});

describe("seat wind", () => {
  it("scores Seat Wind by dealer-relative wind, not fixed physical seat", () => {
    const winning = parseHand("nan nan nan 1w 2w 3w 4t 5t 6t 7o 8o 9o 5w 5w");
    const state = makeState([empty(), empty(), winning, empty()], {
      phase: "discard",
      current: 2,
      dealer: 1,
      allowSelfDrawWin: true,
      discards: 4,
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
    expect(game.jokerTile).not.toBeNull();
    expect(game.jokerTile).toBe(game.wall[game.wall.length - 1]);
    expect(game.ruleset).toBe("wenzhou");
  });

  it("leaves jokerTile null and deals 13 tiles for Hong Kong", () => {
    const game = createGame({ seed: 1234 });
    expect(game.ruleset).toBe("hongkong");
    expect(game.jokerTile).toBeNull();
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
      allowSelfDrawWin: true,
      lastDraw: joker,
      ruleset: "wenzhou",
      jokerTile: joker,
      minFan: 99,
    });
    const actions = getLegalActions(state, 0);
    expect(actions.some((a) => a.type === "zimo")).toBe(true);

    const won = applyAction(state, 0, { type: "zimo" });
    expect(won.phase).toBe("won");
    expect(won.winner).toBe(0);
    // No fan/scoring concept in Wenzhou at all.
    expect(scoreWinner(won)).toBeNull();
    expect(settleScore(won)).toBeNull();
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
      allowSelfDrawWin: true,
      lastDraw: parseTile("bai"),
      ruleset: "wenzhou",
      jokerTile: joker,
      minFan: 99,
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
      allowSelfDrawWin: true,
      lastDraw: parseTile("bai"),
      ruleset: "wenzhou",
      jokerTile: joker,
      minFan: 99,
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
      jokerTile: joker,
    });
    const five = parseTile("5o");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    const won = applyAction(after, 1, { type: "claim", meld: [] });
    expect(won.winner).toBe(1);
    expect(won.winnerType).toBe("hu");
    expect(scoreWinner(won)).toBeNull();
  });

  it("credits the winner's own score by one win, not fan-based points", () => {
    const hand = parseHand(
      "1w 1w 1w 2t 2t 2t dong dong dong zhong zhong zhong nan nan 5o 5o 5o",
    );
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      ruleset: "wenzhou",
      jokerTile: parseTile("9o"),
      scores: [3, 0, 0, 0],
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
      jokerTile: joker,
    });
    const one = parseTile("1w");
    const after = applyAction(state, 0, { type: "discard", tile: one });
    expect(after.openClaims).toEqual([{ seat: 1, type: "peng" }]);

    const claimAction = getLegalActions(after, 1).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [one, one, joker] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toEqual([{ kind: "peng", tiles: [one, one, joker], exposed: true }]);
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
      jokerTile: joker,
    });
    const five = parseTile("5t");
    const after = applyAction(state, 0, { type: "discard", tile: five });
    expect(after.openClaims).toEqual([{ seat: 1, type: "chi" }]);

    const seven = parseTile("7t");
    const claimAction = getLegalActions(after, 1).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [five, joker, seven] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toEqual([{ kind: "chi", tiles: [five, joker, seven], exposed: true }]);
  });

  it("declares a concealed gang using wildcards, but only with at least one real anchor tile", () => {
    const joker = parseTile("9o");
    // 2 real 1w + 2 jokers: enough total, and the 1w anchor is real.
    const hand = parseHand("1w 1w 9o 9o 2t 3t 4t 5t 6t 7t 8t 9t dong nan xi bei zhong");
    const state = makeState([hand, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      jokerTile: joker,
    });
    const one = parseTile("1w");
    const gangAction = getLegalActions(state, 0).find((a) => a.type === "gang" && !a.added);
    expect(gangAction).toEqual({ type: "gang", tile: one, added: false });

    const after = applyAction(state, 0, gangAction!);
    expect(after.players[0]!.melds).toEqual([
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
      current: 0,
      ruleset: "wenzhou",
      jokerTile: joker,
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
      current: 0,
      ruleset: "wenzhou",
      jokerTile: joker,
    });
    const addedGang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added);
    expect(addedGang).toEqual({ type: "gang", tile: one, added: true });

    // No other seat holds anything to rob it with (all empty), so the gang
    // completes immediately, preserving the peng's original real tiles and
    // appending the wildcard as the fourth.
    const after = applyAction(state, 0, addedGang!);
    expect(after.phase).toBe("discard");
    expect(after.players[0]!.melds).toEqual([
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
      current: 0,
      ruleset: "wenzhou",
      jokerTile: joker,
    });
    const addedGang = getLegalActions(state, 0).find((a) => a.type === "gang" && a.added)!;
    const after = applyAction(state, 0, addedGang);
    expect(after.phase).toBe("claim");
    expect(after.pendingGang).toEqual({ seat: 0, tile: one, addedTile: joker });
    expect(after.openClaims).toEqual([{ seat: 1, type: "hu" }]);

    // Seat 1 declines — the window elapses and the gang completes for real.
    const passed = applyAction(after, 1, { type: "pass" });
    expect(passed.players[0]!.melds).toEqual([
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
      jokerTile: joker,
    });
    const after = applyAction(state, 0, { type: "discard", tile: joker });
    expect(after.openClaims).toEqual([{ seat: 1, type: "peng" }]);

    const claimAction = getLegalActions(after, 1).find(
      (a) => a.type === "claim" && a.meld.includes(five),
    )!;
    expect(claimAction).toEqual({ type: "claim", meld: [five, joker, joker] });

    const claimed = applyAction(after, 1, claimAction);
    expect(claimed.players[1]!.melds).toEqual([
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
      jokerTile: joker,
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
      jokerTile: joker,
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
      jokerTile: joker,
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
    expect(pengClaimed.players[1]!.melds).toEqual([
      { kind: "peng", tiles: [one, one, one], exposed: true },
    ]);
    expect(pengClaimed.players[1]!.concealed[joker]).toBe(1);
    expect(pengClaimed.players[1]!.concealed[one]).toBe(0);
    expect(pengClaimed.phase).toBe("discard");
    expect(pengClaimed.current).toBe(1);
  });

  it("offers only a gang (no peng) for 3 real copies, since a peng spends nothing less", () => {
    const joker = parseTile("9o");
    const one = parseTile("1w");
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 2o 3o 4o");
    const claimant = parseHand("1w 1w 1w 2t 3t 4t 5t 6t 7t 8t 9t dong nan");
    const state = makeState([discarder, claimant, empty(), empty()], {
      phase: "discard",
      current: 0,
      ruleset: "wenzhou",
      jokerTile: joker,
    });
    const after = applyAction(state, 0, { type: "discard", tile: one });
    expect(after.openClaims).toEqual([{ seat: 1, type: "gang" }]);
    const claims = getLegalActions(after, 1).filter((a) => a.type === "claim");
    expect(claims).toEqual([{ type: "claim", meld: [one, one, one, one] }]);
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
      jokerTile: joker,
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
    expect(pengClaimed.players[1]!.melds).toEqual([
      { kind: "peng", tiles: [one, one, joker], exposed: true },
    ]);
    expect(pengClaimed.players[1]!.concealed[joker]).toBe(1);
    expect(pengClaimed.players[1]!.concealed[one]).toBe(0);
  });
});
