import { isOnlyPossibleTile, scoreClassicalWinningHand, type ClassicalEntry, type ClassicalWinContext } from "./classical-scoring.js";
import type { FanEntry, FanValue } from "./hongkong-scoring.js";
import { prospectiveMcrScore } from "./mcr-game.js";
import type { McrEntry } from "./mcr-types.js";
import { prospectiveWenzhouTier, type WenzhouTier } from "./settlement.js";
import { knownConcealedGangTiles, seatWindOf, type GameState, type PlayerState, type Seat } from "./state.js";
import { COPIES_PER_TILE, TILE_TYPE_COUNT, type TileId } from "./tiles.js";
import { hasWinShape, prospectiveHongKongScore } from "./win.js";

export interface WaitInfo {
  tile: TileId;
  /* Copies not visible in this seat's hand or melds, any exposed meld, or any discard: an upper
   * bound, since other concealed hands are unknown. */
  remaining: number;
  /* Hong Kong fan for a discard win on `tile`; null in other rulesets. */
  fan: FanValue | null;
  entries: FanEntry[];
  mcr?: {
    discardPoints: number;
    selfDrawPoints: number;
    discardEligible: boolean;
    selfDrawEligible: boolean;
    selfDrawEntries: McrEntry[];
  };
  /* Wenzhou tiers under scoring tiers. */
  wenzhou?: { discardTier: WenzhouTier; selfDrawTier: WenzhouTier };
  /* Classical totals; `entries` are the discard win's. */
  classical?: { discardTotal: number; selfDrawTotal: number; entries: ClassicalEntry[] };
}

function unseenCopies(state: GameState, seat: Seat, tile: TileId): number {
  // The player's own original hand counts as seen, so a hypothetical discard stays visible; the
  // Wenzhou joker indicator is out of play.
  let seen = state.players[seat]!.concealed[tile]! + (state.ruleset === "wenzhou" && tile === state.wenzhou.jokerTile ? 1 : 0);
  for (const [owner, p] of state.players.entries()) {
    for (const meld of p.melds) {
      const known = meld.exposed || owner === seat ? meld.tiles : knownConcealedGangTiles(state.ruleset, meld);
      for (const t of known) if (t === tile) seen++;
    }
    for (const d of p.discards) if (d === tile) seen++;
  }
  return Math.max(0, COPIES_PER_TILE - seen);
}

/* A classical win on `tile` with the hand as held, ignoring the current turn's draw context. */
function classicalWin(state: GameState, seat: Seat, player: PlayerState, counts: Uint8Array, tile: number, selfDrawn: boolean, onlyPossibleTile: boolean) {
  if (state.ruleset !== "classical") return null;
  const win: ClassicalWinContext = {
    tile, selfDrawn, onlyPossibleTile,
    fromDeadWall: false, lastLiveTile: false, lastDiscard: false, robbingGang: false, gangOnGang: false, heavenly: false, earthly: false, dealerNinthWin: false,
  };
  return scoreClassicalWinningHand({
    concealed: counts,
    melds: player.melds,
    flowers: player.flowers,
    seatWind: seatWindOf(seat, state.dealer),
    prevalentWind: state.prevalentWind,
    limit: state.classical.limit,
    win,
  });
}

function waitsFor(state: GameState, seat: Seat, player: PlayerState, concealed: Uint8Array): WaitInfo[] {
  const waits: WaitInfo[] = [];
  const candidate = { ...player, concealed };
  const onlyPossibleTile = state.ruleset === "classical" && isOnlyPossibleTile(concealed, player.melds);
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (!hasWinShape(state, candidate, tile)) continue;
    const counts = Uint8Array.from(concealed);
    counts[tile]!++;
    const score = prospectiveHongKongScore(state, seat, player, counts, tile, false, false);
    const wait: WaitInfo = { tile, remaining: unseenCopies(state, seat, tile), fan: score?.fan ?? null, entries: score?.entries ?? [] };
    if (state.ruleset === "mcr") {
      // Hints ignore the current turn's draw context.
      const neutral = { ...state, wallExhausted: false, drawProvenance: null };
      const discardWin = prospectiveMcrScore(neutral, seat, candidate, false, tile);
      const selfDraw = prospectiveMcrScore(neutral, seat, { ...candidate, concealed: counts }, true, tile);
      if (discardWin && selfDraw) {
        wait.mcr = {
          discardPoints: discardWin.qualifyingPoints,
          selfDrawPoints: selfDraw.qualifyingPoints,
          discardEligible: discardWin.canWin,
          selfDrawEligible: selfDraw.canWin,
          selfDrawEntries: selfDraw.entries,
        };
      }
    }
    const classicalDiscard = classicalWin(state, seat, player, counts, tile, false, onlyPossibleTile);
    const classicalSelfDraw = classicalWin(state, seat, player, counts, tile, true, onlyPossibleTile);
    if (classicalDiscard && classicalSelfDraw) {
      wait.classical = { discardTotal: classicalDiscard.total, selfDrawTotal: classicalSelfDraw.total, entries: classicalDiscard.entries };
    }
    const discardTier = prospectiveWenzhouTier(state, seat, candidate, tile, false);
    const selfDrawTier = prospectiveWenzhouTier(state, seat, candidate, tile, true);
    if (discardTier && selfDrawTier) wait.wenzhou = { discardTier, selfDrawTier };
    waits.push(wait);
  }
  return waits;
}

export function waitsAfterDiscard(state: GameState, seat: Seat, discardTile: TileId): WaitInfo[] {
  const player = state.players[seat]!;
  if (player.concealed[discardTile]! < 1) return [];
  const afterDiscard = Uint8Array.from(player.concealed);
  afterDiscard[discardTile]!--;
  return waitsFor(state, seat, player, afterDiscard);
}

export function currentWaits(state: GameState, seat: Seat): WaitInfo[] {
  const player = state.players[seat]!;
  return waitsFor(state, seat, player, player.concealed);
}

export interface ReachableWait {
  /* The discard that reaches `wait`, or null when the hand as held already waits. */
  discard: TileId | null;
  wait: WaitInfo;
}

function fanBeats(a: FanValue, b: FanValue): boolean {
  if (a === "limit") return b !== "limit";
  if (b === "limit") return false;
  return a > b;
}

/* The best wait reachable from the current hand, either as held or after one discard: by fan in
 * Hong Kong, by self-draw points in MCR and classical. Whichever shape does not match the hand size
 * contributes no waits. */
export function bestReachableWait(state: GameState, seat: Seat): ReachableWait | null {
  if (state.ruleset === "wenzhou") return null;
  const player = state.players[seat]!;
  let best: ReachableWait | null = null;
  const beats = (wait: WaitInfo, current: WaitInfo) =>
    wait.mcr ? wait.mcr.selfDrawPoints > current.mcr!.selfDrawPoints
    : wait.classical ? wait.classical.selfDrawTotal > current.classical!.selfDrawTotal
    : fanBeats(wait.fan!, current.fan!);
  const consider = (discard: TileId | null, waits: WaitInfo[]) => {
    for (const wait of waits) {
      const scored = state.ruleset === "mcr" ? wait.mcr !== undefined : state.ruleset === "classical" ? wait.classical !== undefined : wait.fan !== null;
      if (scored && (best === null || beats(wait, best.wait))) best = { discard, wait };
    }
  };
  consider(null, currentWaits(state, seat));
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (player.concealed[tile]! > 0) consider(tile, waitsAfterDiscard(state, seat, tile));
  }
  return best;
}
