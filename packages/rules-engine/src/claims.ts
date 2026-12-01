import {
  clonePlayers,
  nextSeat,
  type Claim,
  type ClaimType,
  type GameState,
  type PlayerState,
  type Seat,
} from "./state.js";
import { TILE_TYPE_COUNT, canStartChi, isSuited, type TileId } from "./tiles.js";
import { canReplaceGang, drawReplacement } from "./wall.js";
import {
  possibleWenzhouChis,
  possibleWenzhouChisFromWildcard,
  wenzhouDiscardKind,
  wenzhouUniformMelds,
} from "./wenzhou.js";
import { isThirteenOrphans } from "./hand-structure.js";
import { finishWin, meetsWinRequirement, withTile } from "./win.js";

/* Hu outranks gang and peng, which share a tier and outrank chi. Lower is higher priority. */
function claimTier(type: ClaimType): 0 | 1 | 2 {
  return type === "hu" ? 0 : type === "chi" ? 2 : 1;
}

/* The first undecided seat in each tier can act; tiers decide simultaneously. */
export function currentlyOfferedClaims(openClaims: readonly Claim[]): Claim[] {
  const seenTiers = new Set<number>();
  const offered: Claim[] = [];
  for (const c of openClaims) {
    const tier = claimTier(c.type);
    if (seenTiers.has(tier)) continue;
    seenTiers.add(tier);
    offered.push(c);
  }
  return offered;
}

/* Runs containing the discarded `tile`, the other two tiles coming from the hand. */
export function possibleChis(concealed: ArrayLike<number>, tile: TileId): TileId[][] {
  if (!isSuited(tile)) return [];
  const melds: TileId[][] = [];
  for (const start of [tile - 2, tile - 1, tile]) {
    if (start < 0 || !canStartChi(start)) continue;
    const run = [start, start + 1, start + 2];
    if (run.every((t) => t === tile || concealed[t]! > 0)) melds.push(run);
  }
  return melds;
}

function chiMelds(state: GameState, concealed: Uint8Array, tile: TileId): TileId[][] {
  if (state.ruleset !== "wenzhou") return possibleChis(concealed, tile);
  const { jokerTile, rules } = state.wenzhou;
  switch (wenzhouDiscardKind(tile, jokerTile)) {
    case "joker":
      return possibleWenzhouChisFromWildcard(concealed, tile, jokerTile, false, rules.noWildcardClaims);
    case "caishen":
      return possibleWenzhouChisFromWildcard(concealed, tile, jokerTile, true, rules.noWildcardClaims);
    case "real":
      return possibleWenzhouChis(concealed, tile, jokerTile, rules.noWildcardClaims);
  }
}

/* Gangs first, then pengs. A gang needs a replacement tile to remain. */
function pengGangMelds(state: GameState, concealed: Uint8Array, tile: TileId): TileId[][] {
  let melds: TileId[][];
  if (state.ruleset === "wenzhou") {
    const { jokerTile, rules } = state.wenzhou;
    melds = wenzhouUniformMelds(concealed, tile, jokerTile, wenzhouDiscardKind(tile, jokerTile), rules.noWildcardClaims);
  } else {
    melds = [];
    if (concealed[tile]! >= 3) melds.push([tile, tile, tile, tile]);
    if (concealed[tile]! >= 2) melds.push([tile, tile, tile]);
  }
  return canReplaceGang(state) ? melds : melds.filter((meld) => meld.length === 3);
}

/* The concrete melds `claim` can form on the current discard. A hu carries the winning tile as
 * its marker. */
export function claimMelds(state: GameState, claim: Claim): TileId[][] {
  const tile = state.lastDiscard!.tile;
  const concealed = state.players[claim.seat]!.concealed;
  switch (claim.type) {
    case "hu":
      return [[tile]];
    case "chi":
      return chiMelds(state, concealed, tile);
    case "peng":
    case "gang":
      return pengGangMelds(state, concealed, tile);
  }
}

/* Every seat's best claim on a discard, in priority order. `state` precedes the discard, while
 * `players` already reflect it. */
function computeOpenClaims(state: GameState, discarder: Seat, tile: TileId, players: PlayerState[]): Claim[] {
  const others = [1, 2, 3].map((step) => ((discarder + step) % 4) as Seat);
  const claims: Claim[] = others
    .filter((seat) => meetsWinRequirement(state, seat, players[seat]!, false, tile))
    .map((seat) => ({ seat, type: "hu" }));
  const hasEntry = (seat: Seat) => claims.some((c) => c.seat === seat);
  // Wenzhou jokers can give several seats a peng or gang on the same discard.
  for (const seat of others) {
    if (hasEntry(seat)) continue;
    const melds = pengGangMelds(state, players[seat]!.concealed, tile);
    if (melds.length > 0) claims.push({ seat, type: melds.some((m) => m.length === 4) ? "gang" : "peng" });
  }
  const next = nextSeat(discarder);
  if (!hasEntry(next) && chiMelds(state, players[next]!.concealed, tile).length > 0) {
    claims.push({ seat: next, type: "chi" });
  }
  return claims;
}

/* Seats that can win by robbing the current player's gang. Only a Hong Kong or classical Thirteen
 * Orphans may rob a concealed gang. */
export function computeRobbers(state: GameState, tile: TileId, concealed: boolean): Claim[] {
  const claims: Claim[] = [];
  for (let step = 1; step <= 3; step++) {
    const seat = ((state.current + step) % 4) as Seat;
    const player = state.players[seat]!;
    if (concealed && ((state.ruleset !== "hongkong" && state.ruleset !== "classical") || player.melds.length > 0 || !isThirteenOrphans(withTile(player.concealed, tile)))) continue;
    if (meetsWinRequirement(state, seat, player, false, tile, true)) claims.push({ seat, type: "hu" });
  }
  return claims;
}

/* Declare the concealed gang of `tile` from the four physical `tiles`, then draw the replacement. */
export function completeConcealedGang(state: GameState, players: PlayerState[], seat: Seat, tiles: TileId[]): GameState {
  for (const t of tiles) players[seat]!.concealed[t]!--;
  players[seat]!.melds.push({ kind: "gang", tiles, exposed: false });
  return drawReplacement(state, players);
}

/* San Bei points accrue to the seat whose discard the dealer claims: one for a chi or peng, two
 * for a gang, and one more when the dealer promotes such a peng. */
function addSanBeiPoints(state: GameState, feeder: Seat | undefined, points: number): GameState {
  if (state.ruleset !== "wenzhou" || feeder === undefined || feeder === state.dealer) return state;
  const sanBeiPoints = [...state.wenzhou.sanBeiPoints];
  sanBeiPoints[feeder]! += points;
  return { ...state, wenzhou: { ...state.wenzhou, sanBeiPoints } };
}

/* Promote the exposed peng of `tile` with the physical `addedTile`, keeping its original tiles,
 * then draw the replacement. */
export function completeAddedGang(state: GameState, players: PlayerState[], seat: Seat, tile: TileId, addedTile: TileId): GameState {
  const peng = players[seat]!.melds.find((m) => m.kind === "peng" && m.tiles[0] === tile);
  if (!peng) throw new Error(`no exposed peng of tile ${tile} to upgrade`);
  peng.kind = "gang";
  peng.tiles = [...peng.tiles, addedTile];
  const promoted = seat === state.dealer ? addSanBeiPoints(state, peng.claimedFrom, 1) : state;
  return drawReplacement(promoted, players);
}

export function discard(state: GameState, tile: TileId): GameState {
  const players = clonePlayers(state.players);
  const seat = state.current;
  players[seat]!.concealed[tile]!--;
  players[seat]!.discards.push(tile);
  const openClaims = computeOpenClaims(state, seat, tile, players);
  return {
    ...state,
    players,
    lastDiscard: { seat, tile },
    discards: state.discards + 1,
    gangStreak: 0,
    drewThisTurn: false,
    openClaims,
    provisionalClaim: null,
    provisionalMeld: null,
    ...(openClaims.length > 0 ? { phase: "claim" as const } : { current: nextSeat(seat), phase: "draw" as const }),
  };
}

function finalizeClaim(state: GameState, claim: Claim, meld: TileId[]): GameState {
  const discarded = state.lastDiscard!;
  if (claim.type === "hu") {
    // The winning tile stays out of the hand; scoring adds it back.
    return finishWin(state, claim.seat, "hu", discarded.tile, { robbingGang: state.pendingGang !== null });
  }

  const isGang = meld.length === 4;
  const fed = claim.seat === state.dealer ? addSanBeiPoints(state, discarded.seat, isGang ? 2 : 1) : state;
  const players = clonePlayers(fed.players);
  const claimant = players[claim.seat]!;
  const fromHand = new Uint8Array(TILE_TYPE_COUNT);
  for (const tile of meld) fromHand[tile]!++;
  fromHand[discarded.tile]!--;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) claimant.concealed[tile]! -= fromHand[tile]!;
  claimant.melds.push({
    kind: claim.type === "chi" ? "chi" : isGang ? "gang" : "peng",
    tiles: [...meld],
    exposed: true,
    claimedFrom: discarded.seat,
    claimedTile: discarded.tile,
  });
  players[discarded.seat]!.discards.pop();

  const base: GameState = {
    ...fed,
    players,
    current: claim.seat,
    lastDiscard: null,
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
  };
  return isGang ? drawReplacement(base, players) : { ...base, gangStreak: 0, phase: "discard", drewThisTurn: false };
}

/* Apply the best submitted claim once no undecided seat outranks it; otherwise hold it
 * provisionally and drop undecided claims it already beats. */
function settleClaims(state: GameState, openClaims: Claim[], claim: Claim, meld: TileId[]): GameState {
  const higher = openClaims.filter((c) => claimTier(c.type) < claimTier(claim.type));
  if (higher.length === 0) return finalizeClaim({ ...state, openClaims: [] }, claim, meld);
  return { ...state, openClaims: higher, provisionalClaim: claim, provisionalMeld: meld };
}

export function applyClaim(state: GameState, seat: Seat, meld: TileId[]): GameState {
  const own = currentlyOfferedClaims(state.openClaims).find((c) => c.seat === seat);
  if (!own) return state;
  const prior = state.provisionalClaim;
  const best = prior && claimTier(prior.type) <= claimTier(own.type)
    ? { claim: prior, meld: state.provisionalMeld! }
    : { claim: own, meld };
  return settleClaims(state, state.openClaims.filter((c) => c.seat !== seat), best.claim, best.meld);
}

export function pass(state: GameState, seat: Seat): GameState {
  const openClaims = state.openClaims.filter((c) => c.seat !== seat);
  if (state.provisionalClaim) return settleClaims(state, openClaims, state.provisionalClaim, state.provisionalMeld!);
  if (openClaims.length > 0) return { ...state, openClaims };
  const cleared = { ...state, openClaims: [], provisionalClaim: null, provisionalMeld: null };
  if (state.pendingGang) {
    const { seat: gangSeat, tile, addedTile, concealed } = state.pendingGang;
    const players = clonePlayers(state.players);
    const resumed = { ...cleared, lastDiscard: null, pendingGang: null };
    if (!concealed) return completeAddedGang(resumed, players, gangSeat, tile, addedTile);
    players[gangSeat]!.concealed[addedTile]!++;
    return completeConcealedGang(resumed, players, gangSeat, [tile, tile, tile, tile]);
  }
  return { ...cleared, current: nextSeat(state.lastDiscard!.seat), gangStreak: 0, phase: "draw", drewThisTurn: false };
}
