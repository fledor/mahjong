import { decomposeHand, isThirteenOrphans } from "./hand-structure.js";
import { EIGHT_IMMORTALS, FLOWER_HAND, scoreHongKongHand, type FanValue, type HongKongScore } from "./hongkong-scoring.js";
import { decomposeMcrHand } from "./mcr-decomposition.js";
import { prospectiveMcrScore } from "./mcr-game.js";
import { seatWindOf, type GameState, type PlayerState, type Seat, type WenzhouGameState, type WinRecord } from "./state.js";
import { totalTileCount, type TileId } from "./tiles.js";
import { canCompleteWenzhouEightPairs, canCompleteWenzhouHand } from "./wenzhou.js";

export function withTile(concealed: Uint8Array, tile: TileId | undefined): Uint8Array {
  const counts = Uint8Array.from(concealed);
  if (tile !== undefined) counts[tile]!++;
  return counts;
}

/* Hong Kong shapes: four melds and a pair or Thirteen Orphans. Declared melds stay fixed; only
 * the concealed remainder is decomposed. */
export function hasHongKongWinShape(player: PlayerState, extraTile?: TileId): boolean {
  const counts = withTile(player.concealed, extraTile);
  if (totalTileCount(counts) !== (4 - player.melds.length) * 3 + 2) return false;
  return decomposeHand({ concealed: counts, melds: player.melds }).length > 0
    || (player.melds.length === 0 && isThirteenOrphans(counts));
}

/* Five melds and a pair with jokers and White Dragon filling gaps, or Eight Pairs under scoring
 * tiers. Niu forbids a joker-completed pair on a discard win. */
function hasWenzhouWinShape(state: WenzhouGameState, player: PlayerState, extraTile: TileId | undefined, selfDrawn: boolean): boolean {
  const { jokerTile, rules } = state.wenzhou;
  const counts = withTile(player.concealed, extraTile);
  const meldsNeeded = 5 - player.melds.length;
  if (totalTileCount(counts) !== meldsNeeded * 3 + 2) return false;
  if (canCompleteWenzhouHand(counts, meldsNeeded, jokerTile, selfDrawn || !rules.niuPairRestriction)) return true;
  return player.melds.length === 0 && rules.scoringTiers && canCompleteWenzhouEightPairs(counts, jokerTile);
}

/* Whether the hand, plus `extraTile` if given, is complete in `state`'s ruleset. */
export function hasWinShape(state: GameState, player: PlayerState, extraTile?: TileId, selfDrawn = true): boolean {
  switch (state.ruleset) {
    case "wenzhou":
      return hasWenzhouWinShape(state, player, extraTile, selfDrawn);
    case "mcr":
      return decomposeMcrHand({ concealed: withTile(player.concealed, extraTile), melds: player.melds }).length > 0;
    case "hongkong":
    case "classical":
      return hasHongKongWinShape(player, extraTile);
  }
}

export function noMeldsDeclared(state: GameState): boolean {
  return state.players.every((p) => p.melds.length === 0);
}

/* Score a prospective Hong Kong win with the same context `scoreWinner` uses, so the minimum-fan
 * gate, hints and final scoring agree. Claims are evaluated before the discard is counted, so the
 * dealer's first discard is `discards === 0` here and `discards === 1` in `finishWin`. */
export function prospectiveHongKongScore(
  state: GameState,
  seat: Seat,
  player: PlayerState,
  counts: Uint8Array,
  winningTile: TileId | null,
  selfDrawn: boolean,
  robbingGang: boolean,
): HongKongScore | null {
  if (state.ruleset !== "hongkong") return null;
  return scoreHongKongHand(counts, {
    seatWind: seatWindOf(seat, state.dealer),
    prevalentWind: state.prevalentWind,
    selfDrawn,
    winningTile,
    fullyConcealed: player.melds.every((m) => !m.exposed),
    gangCount: player.melds.filter((m) => m.kind === "gang").length,
    winByGang: selfDrawn && state.gangStreak >= 1,
    robbingGang,
    winByDoubleGang: selfDrawn && state.gangStreak >= 2,
    winByLastCatch: state.wallExhausted,
    heavenlyHand: selfDrawn && state.discards === 0 && state.gangStreak === 0,
    earthlyHand: !selfDrawn && !robbingGang && state.discards === 0 && noMeldsDeclared(state),
    flowers: player.flowers,
    noFlowersBonus: state.hongKong.noFlowersBonus,
    consecutiveDealerBonus: state.hongKong.consecutiveDealerBonus,
    dealerStreak: state.dealerStreak,
  }, player.melds);
}

function prospectiveFan(state: GameState, seat: Seat, selfDrawn: boolean, extraTile: TileId | undefined, robbingGang: boolean): FanValue | null {
  const player = state.players[seat]!;
  if (!hasHongKongWinShape(player, extraTile)) return null;
  const counts = withTile(player.concealed, extraTile);
  return prospectiveHongKongScore(state, seat, player, counts, extraTile ?? state.lastDraw, selfDrawn, robbingGang)?.fan ?? null;
}

/* The fan a Hong Kong win on the hand as held would score, regardless of the table minimum. */
export function currentHandFan(state: GameState, seat: Seat, selfDrawn: boolean): FanValue | null {
  if (state.ruleset !== "hongkong") return null;
  return prospectiveFan(state, seat, selfDrawn, undefined, false);
}

export function meetsMinFan(fan: FanValue | null, minFan: number): boolean {
  if (fan === null) return false;
  return minFan <= 0 || fan === "limit" || fan >= minFan;
}

/* A complete hand that also meets the ruleset's qualification: Hong Kong's minimum fan or MCR's
 * eight points. Wenzhou and classical have none. */
export function meetsWinRequirement(
  state: GameState,
  seat: Seat,
  player: PlayerState,
  selfDrawn: boolean,
  extraTile?: TileId,
  robbingGang = false,
): boolean {
  if (!hasWinShape(state, player, extraTile, selfDrawn)) return false;
  switch (state.ruleset) {
    case "wenzhou":
    case "classical":
      return true;
    case "mcr":
      return prospectiveMcrScore(state, seat, player, selfDrawn, extraTile ?? state.lastDraw, robbingGang)?.canWin ?? false;
    case "hongkong":
      return meetsMinFan(prospectiveFan(state, seat, selfDrawn, extraTile, robbingGang), state.hongKong.minFan);
  }
}

type WinFlags = Partial<Pick<WinRecord, "robbingGang" | "byGang" | "byDoubleGang" | "flowerHand" | "eightImmortals">>;

export function finishWin(state: GameState, seat: Seat, type: "hu" | "zimo", tile: TileId | null, flags: WinFlags = {}): GameState {
  const robbingGang = flags.robbingGang ?? false;
  return {
    ...state,
    win: {
      seat,
      type,
      tile,
      discarder: type === "hu" ? state.lastDiscard?.seat ?? null : null,
      robbingGang,
      byGang: flags.byGang ?? false,
      byDoubleGang: flags.byDoubleGang ?? false,
      lastCatch: state.wallExhausted,
      heavenly: type === "zimo" && state.discards === 0 && state.gangStreak === 0,
      // A win on the dealer's first discard, or in Wenzhou a non-dealer's self-draw on their first
      // turn, before any claim or gang.
      earthly:
        seat !== state.dealer &&
        noMeldsDeclared(state) &&
        (type === "hu"
          ? !robbingGang && state.discards === 1
          : state.ruleset === "wenzhou" && state.players[seat]!.discards.length === 0),
      flowerHand: flags.flowerHand ?? false,
      eightImmortals: flags.eightImmortals ?? false,
    },
    phase: "won",
    openClaims: [],
    provisionalClaim: null,
    provisionalMeld: null,
    pendingGang: null,
  };
}

/* The Hong Kong score of a finished hand. */
export function scoreWinner(state: GameState): HongKongScore | null {
  const { win } = state;
  if (state.ruleset !== "hongkong" || state.phase !== "won" || !win) return null;
  const player = state.players[win.seat]!;
  if (win.eightImmortals) return { fan: EIGHT_IMMORTALS.fan, entries: [{ ...EIGHT_IMMORTALS, tiles: player.flowers }] };
  if (win.flowerHand) return { fan: FLOWER_HAND.fan, entries: [{ ...FLOWER_HAND, tiles: player.flowers }] };
  const counts = withTile(player.concealed, win.type === "hu" && win.tile !== null ? win.tile : undefined);
  return scoreHongKongHand(counts, {
    seatWind: seatWindOf(win.seat, state.dealer),
    prevalentWind: state.prevalentWind,
    selfDrawn: win.type === "zimo",
    winningTile: win.tile,
    fullyConcealed: player.melds.every((m) => !m.exposed),
    gangCount: player.melds.filter((m) => m.kind === "gang").length,
    winByGang: win.byGang,
    robbingGang: win.robbingGang,
    winByDoubleGang: win.byDoubleGang,
    winByLastCatch: win.lastCatch,
    heavenlyHand: win.heavenly,
    earthlyHand: win.earthly,
    flowers: player.flowers,
    noFlowersBonus: state.hongKong.noFlowersBonus,
    consecutiveDealerBonus: state.hongKong.consecutiveDealerBonus,
    dealerStreak: state.dealerStreak,
  }, player.melds);
}
