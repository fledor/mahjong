import {
  EIGHT_IMMORTALS,
  isSuited,
  rankOf,
  scoreHongKongHand,
  scoreMcrHand,
  type FixedMeld,
  type McrPatternId,
  type TileId,
} from "@mahjong/rules-engine";

export const IDLE_CLEAR_MS = 30000;
const ASSIST_CHANCE = 0.7;
// A suited tile spreads its bias over five candidates, so an honor needs a lower chance for the same
// tile to come up as often.
const HONOR_ASSIST_CHANCE = 0.13;
const MELDS_TO_WIN = 4;
const MAX_SELECTED = 4;
export const FIRST_FLOWER = 34;
const FLOWER_COUNT = 8;

export interface CatchMeld {
  kind: "chi" | "peng" | "gang";
  tiles: TileId[];
}

/* A background tile the player has clicked while it is still on screen. The cycle tells apart
 * successive tiles in one slot. */
export interface SelectedTile {
  slot: number;
  cycle: number;
  tile: TileId;
}

export interface CatchState {
  melds: CatchMeld[];
  /* Flowers are bonus tiles: caught alone and never part of a meld. */
  flowers: TileId[];
  selected: SelectedTile[];
  /* Selected tiles that steer spawning; collecting a meld clears it. */
  biased: SelectedTile[];
  lastCatchAt: number;
  win: CatchWin | null;
}

export interface CatchWin {
  melds: CatchMeld[];
  /* Null for the eight-flower win, which has no pair. */
  pair: TileId | null;
  flowers: TileId[];
  mcr: { points: number; entries: { id: McrPatternId; name: string }[] } | null;
  hongKong: { fan: number | "limit"; names: string[] } | null;
}

export const EMPTY_CATCH: CatchState = { melds: [], flowers: [], selected: [], biased: [], lastCatchAt: 0, win: null };

export function isCatchEmpty(state: CatchState): boolean {
  return state.melds.length === 0 && state.flowers.length === 0 && state.selected.length === 0 && state.win === null;
}

export function gapScale(boosted: boolean): number {
  return boosted ? 0.22 : 1;
}

export function tickCatch(state: CatchState, now: number): CatchState {
  if (state.win || !state.lastCatchAt || now - state.lastCatchAt < IDLE_CLEAR_MS || isCatchEmpty(state)) return state;
  return EMPTY_CATCH;
}

function heldCount(state: CatchState, tile: TileId): number {
  return (
    state.melds.reduce((sum, meld) => sum + meld.tiles.filter(t => t === tile).length, 0) +
    state.selected.filter(entry => entry.tile === tile).length
  );
}

function findMeld(selected: SelectedTile[], tile: TileId): { meld: CatchMeld; used: SelectedTile[] } | null {
  const has = (t: TileId) => selected.filter(entry => entry.tile === t);
  const same = has(tile);
  if (same.length >= 3) return { meld: { kind: "peng", tiles: [tile, tile, tile] }, used: same.slice(0, 3) };
  if (!isSuited(tile)) return null;
  const rank = rankOf(tile);
  for (let start = Math.max(1, rank - 2); start <= Math.min(7, rank); start++) {
    const tiles = [start, start + 1, start + 2].map(r => tile - rank + r);
    const used = tiles.map(t => has(t)[0]);
    if (used.every(Boolean)) return { meld: { kind: "chi", tiles }, used: used as SelectedTile[] };
  }
  return null;
}

export interface CatchResult {
  state: CatchState;
  /* Slots whose tiles go into the collection and should disappear from the background. */
  consumed: number[];
}

/* Toggles a clicked tile. Melds, flowers and the final pair are collected as soon as they are
 * complete; a fifth copy of a tile cannot exist, so it cannot be selected. */
export function selectTile(previous: CatchState, pick: SelectedTile, now: number): CatchResult {
  const state = previous.win ? EMPTY_CATCH : previous;
  const { tile } = pick;
  const isSame = (entry: SelectedTile) => entry.slot === pick.slot && entry.cycle === pick.cycle;
  const unchanged = { state: previous, consumed: [] };

  if (state.selected.some(isSame)) {
    return { state: { ...state, selected: state.selected.filter(entry => !isSame(entry)), biased: state.biased.filter(entry => !isSame(entry)) }, consumed: [] };
  }
  if (tile >= FIRST_FLOWER) {
    if (state.flowers.includes(tile)) return unchanged;
    const flowers = [...state.flowers, tile];
    const win = flowers.length === FLOWER_COUNT ? eightImmortalsWin(state.melds, flowers) : null;
    return { state: { ...state, flowers, selected: win ? [] : state.selected, biased: win ? [] : state.biased, lastCatchAt: now, win }, consumed: [pick.slot] };
  }
  if (heldCount(state, tile) >= 4) return unchanged;

  const pengIndex = state.melds.findIndex(meld => meld.kind === "peng" && meld.tiles[0] === tile);
  if (pengIndex >= 0) {
    const melds = state.melds.map((meld, i): CatchMeld => (i === pengIndex ? { kind: "gang", tiles: [tile, tile, tile, tile] } : meld));
    return { state: { ...state, melds, biased: [], lastCatchAt: now }, consumed: [pick.slot] };
  }

  const selected = [...state.selected, pick].slice(-MAX_SELECTED);
  let next: CatchState = { ...state, selected, biased: [...state.biased, pick].filter(entry => selected.includes(entry)), lastCatchAt: now };
  const consumed: number[] = [];
  if (next.melds.length < MELDS_TO_WIN) {
    const found = findMeld(next.selected, tile);
    if (found) {
      next = { ...next, melds: [...next.melds, found.meld], selected: next.selected.filter(entry => !found.used.includes(entry)), biased: [] };
      consumed.push(...found.used.map(entry => entry.slot));
    }
  }
  if (next.melds.length === MELDS_TO_WIN) {
    const pairTiles = next.selected.filter(entry => entry.tile === tile);
    const other = next.selected.find(entry => entry.tile !== tile && next.selected.filter(e => e.tile === entry.tile).length >= 2);
    const pairEntries = pairTiles.length >= 2 ? pairTiles.slice(0, 2) : other ? next.selected.filter(entry => entry.tile === other.tile).slice(0, 2) : null;
    if (pairEntries) {
      consumed.push(...pairEntries.map(entry => entry.slot));
      const win = evaluateCatchHand(next.melds, pairEntries[0]!.tile, next.flowers);
      return { state: { ...next, selected: next.selected.filter(entry => !pairEntries.includes(entry)), biased: [], win }, consumed };
    }
  }
  return { state: next, consumed };
}

export function dropSelected(state: CatchState, slot: number, cycle: number): CatchState {
  const keep = (entry: SelectedTile) => !(entry.slot === slot && entry.cycle === cycle);
  const selected = state.selected.filter(keep);
  return selected.length === state.selected.length ? state : { ...state, selected, biased: state.biased.filter(keep) };
}

/* Collected melds count as exposed, as if claimed; only the pair stays concealed. */
export function evaluateCatchHand(melds: CatchMeld[], pair: TileId, flowers: TileId[]): CatchWin {
  const concealed = new Uint8Array(34);
  concealed[pair]! += 2;
  const fixed: FixedMeld[] = melds.map(meld => ({ kind: meld.kind, tiles: meld.tiles, exposed: true }));
  const winningTile = pair;
  const mcr = scoreMcrHand({
    concealed,
    melds: fixed,
    context: { winningTile, selfDrawn: true, seatWind: "dong", prevalentWind: "dong", flowers },
  });
  const hk = scoreHongKongHand(
    concealed,
    { seatWind: "dong", prevalentWind: "dong", selfDrawn: true, winningTile, fullyConcealed: true, flowers },
    fixed,
  );
  return {
    melds,
    pair,
    flowers,
    mcr: mcr ? { points: mcr.totalPoints, entries: mcr.entries.map(({ id, name }) => ({ id, name })) } : null,
    hongKong: hk ? { fan: hk.fan, names: hk.entries.map(entry => entry.name) } : null,
  };
}

/* Hong Kong only: MCR has no all-flowers win. */
function eightImmortalsWin(melds: CatchMeld[], flowers: TileId[]): CatchWin {
  return { melds, pair: null, flowers, mcr: null, hongKong: { fan: EIGHT_IMMORTALS.fan, names: [EIGHT_IMMORTALS.name] } };
}

function remainingCopies(state: CatchState, onScreen: readonly TileId[], tile: TileId): number {
  const total = tile >= FIRST_FLOWER ? 1 : 4;
  const boxed =
    (state.win?.melds ?? state.melds).reduce((sum, meld) => sum + meld.tiles.filter(t => t === tile).length, 0) +
    (state.win?.pair === tile ? 2 : 0) +
    (state.flowers.includes(tile) ? 1 : 0);
  return total - boxed - onScreen.filter(t => t === tile).length;
}

/* Biases toward the selection made since the last collected meld. */
export function pickCatchTile(state: CatchState, onScreen: readonly TileId[] = [], random = Math.random): TileId {
  const available = Array.from({ length: 42 }, (_, tile) => tile).filter(tile => remainingCopies(state, onScreen, tile) > 0);
  const uniform = () => available[Math.floor(random() * available.length)]!;
  if (state.biased.length === 0) return uniform();
  const { tile: source } = state.biased[Math.floor(random() * state.biased.length)]!;
  if (random() >= (isSuited(source) ? ASSIST_CHANCE : HONOR_ASSIST_CHANCE)) return uniform();
  const candidates = [source];
  if (isSuited(source)) {
    const rank = rankOf(source);
    for (const delta of [-2, -1, 1, 2]) {
      const r = rank + delta;
      if (r >= 1 && r <= 9) candidates.push(source + delta);
    }
  }
  const usable = candidates.filter(tile => available.includes(tile));
  return usable.length ? usable[Math.floor(random() * usable.length)]! : uniform();
}
