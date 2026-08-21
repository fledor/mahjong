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
    kongStreak: 0,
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
    pendingClaim: null,
    pendingKong: null,
    winner: null,
    winnerType: null,
    winningTile: null,
    discarderSeat: null,
    robbingKong: false,
    winByKong: false,
    winByDoubleKong: false,
    heavenlyHand: false,
    earthlyHand: false,
    winByLastCatch: false,
    flowerHand: false,
    eightImmortals: false,
    roundNumber: 1,
    scores: [0, 0, 0, 0],
    minFan: 0,
    noFlowersBonus: false,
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

  it("starts on the dealer (seat 0) in draw phase with the dead wall reserved", () => {
    const game = createGame({ seed: 1234 });
    expect(game.current).toBe(0);
    expect(game.phase).toBe("draw");
    expect(game.wallIndex).toBeGreaterThanOrEqual(52);
    expect(tilesRemaining(game)).toBe(144 - 14 - game.wallIndex);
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
    const after = applyAction(game, { type: "draw" });
    expect(after.phase).toBe("discard");
    expect(after.allowSelfDrawWin).toBe(true);
    expect(after.lastDraw).not.toBeNull();
    const total = fullHandCounts(after.players[0]!).reduce((a, b) => a + b, 0);
    expect(total).toBe(14);
  });

  it("discard advances to the next seat in draw phase", () => {
    const game = createGame({ seed: 1 });
    const drawn = applyAction(game, { type: "draw" });
    const tile = getLegalActions(drawn).find(
      (a): a is Extract<Action, { type: "discard" }> => a.type === "discard",
    )!.tile;
    const after = applyAction(drawn, { type: "discard", tile });
    expect(after.phase).toBe("draw");
    expect(after.current).toBe(1);
    expect(after.lastDiscard).toEqual({ seat: 0, tile });
    expect(after.players[0]!.discards).toEqual([tile]);
  });

  it("drawing an empty wall ends in a draw game", () => {
    const game = makeState([empty(), empty(), empty(), empty()], {
      phase: "draw",
      wallIndex: 136,
    });
    const after = applyAction(game, { type: "draw" });
    expect(after.phase).toBe("draw-game");
  });
});

describe("pon", () => {
  it("offers a pon to a player holding two of the discarded tile", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, nan, empty(), empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, { type: "discard", tile: five });
    expect(after.phase).toBe("claim");
    expect(after.pendingClaim).toEqual({ seat: 1, type: "pon" });

    const claimAction = getLegalActions(after).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [five, five, five] });

    const claimed = applyAction(after, claimAction);
    expect(claimed.current).toBe(1);
    expect(claimed.phase).toBe("discard");
    expect(claimed.players[1]!.melds).toEqual([
      { kind: "pung", tiles: [five, five, five], exposed: true },
    ]);
    expect(claimed.players[1]!.concealed[five]).toBe(0);
    expect(claimed.players[0]!.discards).toEqual([]);
  });
});

describe("chi", () => {
  it("offers a chi to the next seat with all possible chows", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("3w 4w 6w 7w 2t 3t 4t 5t 6t 7t 8t 9t 1o");
    const state = makeState([discarder, nan, empty(), empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, { type: "discard", tile: five });
    expect(after.pendingClaim).toEqual({ seat: 1, type: "chi" });

    const claimActions = getLegalActions(after).filter((a) => a.type === "claim");
    expect(claimActions).toHaveLength(3);
    const melds = claimActions.map((a) => (a as Extract<Action, { type: "claim" }>).meld);
    expect(melds).toContainEqual([parseTile("3w"), parseTile("4w"), five]);
    expect(melds).toContainEqual([parseTile("4w"), five, parseTile("6w")]);
    expect(melds).toContainEqual([five, parseTile("6w"), parseTile("7w")]);

    const claimed = applyAction(after, {
      type: "claim",
      meld: [parseTile("3w"), parseTile("4w"), five],
    });
    expect(claimed.players[1]!.melds).toEqual([
      { kind: "chow", tiles: [parseTile("3w"), parseTile("4w"), five], exposed: true },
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

    const after = applyAction(state, { type: "discard", tile: nine });
    expect(after.pendingClaim).toEqual({ seat: 1, type: "hu" });

    const claimed = applyAction(after, { type: "claim", meld: [nine, nine, nine] });
    expect(claimed.phase).toBe("won");
    expect(claimed.winner).toBe(1);
    expect(claimed.winnerType).toBe("hu");
    expect(claimed.winningTile).toBe(nine);

    const score = scoreWinner(claimed);
    expect(score).not.toBeNull();
    expect(score!.entries.map((e) => e.name)).toContain("All One Suit");
  });
});

describe("claim priority", () => {
  it("prefers hu over pon and chi", () => {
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

    const after = applyAction(state, { type: "discard", tile: five });
    expect(after.pendingClaim).toEqual({ seat: 1, type: "hu" });
  });

  it("prefers pon over chi regardless of seat distance", () => {
    const discarder = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 1o 1o 1o 5w 5w");
    const nan = parseHand("3w 4w 6w 7w 2t 3t 4t 5t 6t 7t 8t 9t 1o");
    const xi = parseHand("5w 5w 2t 3t 4t 5t 6t 7t 8t 9t 1o 2o 3o");
    const state = makeState([discarder, nan, xi, empty()], {
      phase: "discard",
      current: 0,
    });
    const five = parseTile("5w");
    const after = applyAction(state, { type: "discard", tile: five });
    expect(after.pendingClaim).toEqual({ seat: 2, type: "pon" });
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
    const after = applyAction(state, { type: "discard", tile: five });
    expect(after.pendingClaim).toEqual({ seat: 1, type: "pon" });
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
    const actions = getLegalActions(state);
    expect(actions.some((a) => a.type === "zimo")).toBe(true);

    const after = applyAction(state, { type: "zimo" });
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
    const actions = getLegalActions(state);
    expect(actions.some((a) => a.type === "zimo")).toBe(false);
    expect(actions.every((a) => a.type === "discard")).toBe(true);
  });
});

describe("kong", () => {
  function emptyPlayer(): PlayerState {
    return { concealed: empty(), melds: [], discards: [], flowers: [] };
  }

  function withPlayers(players: PlayerState[], opts: Partial<GameState> = {}): GameState {
    return makeState([empty(), empty(), empty(), empty()], { players, ...opts });
  }

  it("declares a concealed kong and draws a replacement", () => {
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
    const kong = getLegalActions(state).find((a) => a.type === "kong" && !a.added)!;
    expect(kong).toEqual({ type: "kong", tile: w1, added: false });

    const after = applyAction(state, kong);
    expect(after.players[0]!.melds).toEqual([
      { kind: "kong", tiles: [w1, w1, w1, w1], exposed: false },
    ]);
    expect(after.players[0]!.concealed[w1]).toBe(0);
    expect(after.replacementDraws).toBe(1);
    expect(after.kongStreak).toBe(1);
    expect(after.phase).toBe("discard");
    expect(after.allowSelfDrawWin).toBe(true);
  });

  it("adds a fourth tile to an exposed pung (small kong)", () => {
    const w9 = parseTile("9w");
    const p0: PlayerState = {
      concealed: parseHand("9w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w"),
      melds: [{ kind: "pung", tiles: [w9, w9, w9], exposed: true }],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([p0, emptyPlayer(), emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      current: 0,
    });
    const kong = getLegalActions(state).find((a) => a.type === "kong" && a.added)!;
    expect(kong).toEqual({ type: "kong", tile: w9, added: true });

    const after = applyAction(state, kong);
    expect(after.players[0]!.melds).toEqual([
      { kind: "kong", tiles: [w9, w9, w9, w9], exposed: true },
    ]);
    expect(after.kongStreak).toBe(1);
    expect(after.phase).toBe("discard");
  });

  it("lets an opponent rob an added kong", () => {
    const w9 = parseTile("9w");
    const robber: PlayerState = {
      concealed: parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const konger: PlayerState = {
      concealed: parseHand("9w 2w 3w 4w 5w 6w 7w 1w 2w 3w 4w 5w 6w"),
      melds: [{ kind: "pung", tiles: [w9, w9, w9], exposed: true }],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([konger, robber, emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      current: 0,
    });
    const kong = getLegalActions(state).find((a) => a.type === "kong" && a.added)!;
    const after = applyAction(state, kong);

    expect(after.phase).toBe("claim");
    expect(after.pendingKong).toEqual({ seat: 0, tile: w9 });
    expect(after.pendingClaim).toEqual({ seat: 1, type: "hu" });

    const won = applyAction(after, { type: "claim", meld: [w9, w9, w9] });
    expect(won.phase).toBe("won");
    expect(won.winner).toBe(1);
    expect(won.robbingKong).toBe(true);

    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Robbing the Kong");
  });

  it("claims a kong from a discard (large kong)", () => {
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
    const after = applyAction(state, { type: "discard", tile: w1 });
    expect(after.pendingClaim).toEqual({ seat: 1, type: "kong" });

    const claimAction = getLegalActions(after).find((a) => a.type === "claim")!;
    expect(claimAction).toEqual({ type: "claim", meld: [w1, w1, w1, w1] });

    const claimed = applyAction(after, claimAction);
    expect(claimed.players[1]!.melds).toEqual([
      { kind: "kong", tiles: [w1, w1, w1, w1], exposed: true },
    ]);
    expect(claimed.kongStreak).toBe(1);
    expect(claimed.current).toBe(1);
    expect(claimed.phase).toBe("discard");
  });

  it("scores a self-pick on a kong replacement as win by kong", () => {
    const p0: PlayerState = {
      concealed: parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w"),
      melds: [],
      discards: [],
      flowers: [],
    };
    const state = withPlayers([p0, emptyPlayer(), emptyPlayer(), emptyPlayer()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      kongStreak: 0,
    });
    // Put 9w at the dead-wall tail.
    const wall = state.wall.slice();
    wall[wall.length - 1] = parseTile("9w");
    const seeded = { ...state, wall };

    const afterKong = applyAction(seeded, {
      type: "kong",
      tile: parseTile("1w"),
      added: false,
    });
    expect(afterKong.allowSelfDrawWin).toBe(true);
    expect(canWin(afterKong.players[0]!)).toBe(true);

    const won = applyAction(afterKong, { type: "zimo" });
    expect(won.winByKong).toBe(true);
    expect(won.winByDoubleKong).toBe(false);
    const score = scoreWinner(won);
    expect(score!.entries.map((e) => e.name)).toContain("Win by Kong");
  });
});

describe("flowers", () => {
  it("reveals a flower on draw and replaces it from the dead wall", () => {
    // testWall() puts flowers at the head, so the first draw is a flower.
    const state = makeState([empty(), empty(), empty(), empty()], {
      phase: "draw",
      current: 0,
    });
    const after = applyAction(state, { type: "draw" });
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

  it("makes the winner the next dealer and carries scores", () => {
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
});

describe("minimum fan", () => {
  it("blocks a win below the configured minimum fan", () => {
    const winning = parseHand("1w 2w 3w 4w 5w 6w 7t 7t 7t 8t 8t 8t 9o 9o");

    const noMin = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      minFan: 0,
    });
    expect(getLegalActions(noMin).some((a) => a.type === "zimo")).toBe(true);

    const withMin = makeState([winning, empty(), empty(), empty()], {
      phase: "discard",
      current: 0,
      allowSelfDrawWin: true,
      minFan: 3,
    });
    expect(getLegalActions(withMin).some((a) => a.type === "zimo")).toBe(false);
  });
});
