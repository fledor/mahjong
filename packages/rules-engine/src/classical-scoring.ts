import { decomposeHand, groupTiles, isThirteenOrphans, physicalHandCounts, type FixedMeld, type HandGroup } from "./hand-structure.js";
import { seatWindOf, type GameState, type Seat } from "./state.js";
import {
  FLOWER_START,
  TILE_TYPE_COUNT,
  Wind,
  dragonOf,
  isDragon,
  isHonor,
  isTerminal,
  isTerminalOrHonor,
  isWind,
  parseTile,
  suitOf,
  totalTileCount,
  windOf,
  type DragonName,
  type TileId,
  type WindName,
} from "./tiles.js";

/* DMJL classical scoring; see docs/rules.md "Classical". Every hand scores: the winner's with the
 * going-out points and the winning-hand doubles, the others with their sets, one pair, flowers and
 * the doubles for every hand. A hand's total is points × 2^doubles, capped at the limit. */

export type ClassicalEntryKind = "points" | "doubles" | "limit";

export interface ClassicalEntry {
  name: string;
  kind: ClassicalEntryKind;
  value: number;
  /* The physical tiles that earn the entry. */
  tiles: TileId[];
}

export interface ClassicalHandScore {
  points: number;
  doubles: number;
  limitHand: string | null;
  /* points × 2^doubles before the cap. */
  raw: number;
  total: number;
  entries: ClassicalEntry[];
}

export interface ClassicalWinContext {
  tile: TileId;
  selfDrawn: boolean;
  /* The winning tile came straight from the dead wall as a gang replacement. */
  fromDeadWall: boolean;
  /* The last tile of the live wall, self-drawn. */
  lastLiveTile: boolean;
  /* A discard won after the live wall ran out. */
  lastDiscard: boolean;
  robbingGang: boolean;
  /* Self-drawn on the replacement of a second gang declared in one turn. */
  gangOnGang: boolean;
  heavenly: boolean;
  earthly: boolean;
  /* East's ninth consecutive win. */
  dealerNinthWin: boolean;
  /* Exactly one tile type completes the hand before the win, judged by shape alone. */
  onlyPossibleTile: boolean;
}

export interface ClassicalHandInput {
  /* For the winner, including the winning tile. */
  concealed: ArrayLike<number>;
  melds: readonly FixedMeld[];
  flowers: readonly TileId[];
  seatWind: WindName;
  prevalentWind: WindName;
  limit: number;
  /* Absent for a losing hand. */
  win?: ClassicalWinContext;
}

const LIMIT = {
  heavenly: "Heavenly Hand",
  earthly: "Earthly Hand",
  concealedPureSuit: "Concealed Pure One Suit",
  hiddenTreasure: "Hidden Treasure",
  allHonors: "All Honors",
  allTerminals: "All Terminals",
  twistingSnake: "Twisting Snake",
  allGangs: "All Gangs",
  greatThreeDragons: "Great Three Dragons",
  greatFourWinds: "Great Four Winds",
  allGreen: "All Green",
  nineGates: "Nine Gates",
  thirteenOrphans: "Thirteen Orphans",
  gangOnGang: "Gang on Gang",
  plumBlossom: "Plum Blossom on the Roof",
  moon: "Moon from the Bottom of the Sea",
  carryingPole: "Scratching a Carrying Pole",
  nineWins: "Nine Successive Wins",
} as const;

export const CLASSICAL_LIMIT_HAND_NAMES: readonly string[] = Object.values(LIMIT);

const DRAGON_LABEL: Record<DragonName, string> = { zhong: "Red", fa: "Green", bai: "White" };

const GREEN_TILES = new Set(["2t", "3t", "4t", "6t", "8t", "fa"].map(parseTile));
const PLUM_BLOSSOM_TILE = parseTile("5o");
const MOON_TILE = parseTile("1o");
const CARRYING_POLE_TILE = parseTile("2t");

const SEASONS = [0, 1, 2, 3].map((i) => FLOWER_START + i);
const BLOOMS = [4, 5, 6, 7].map((i) => FLOWER_START + i);

interface ScoredGroup {
  type: HandGroup["type"];
  tile: TileId;
  exposed: boolean;
}

const isTriplet = (group: ScoredGroup) => group.type === "peng" || group.type === "gang";
const tilesOf = (group: ScoredGroup) => groupTiles(group);

function setPoints(group: ScoredGroup): number {
  if (!isTriplet(group)) return 0;
  const major = isTerminalOrHonor(group.tile);
  const base = group.type === "gang" ? (major ? 16 : 8) : major ? 4 : 2;
  return group.exposed ? base : base * 2;
}

function setName(group: ScoredGroup): string {
  return `${group.exposed ? "Exposed" : "Concealed"} ${group.type === "gang" ? "Gang" : "Peng"}`;
}

/* A dragon pair, and the seat and prevalent wind pairs, which add up when one wind is both. */
function pairEntries(tile: TileId, seatWind: WindName, prevalentWind: WindName): ClassicalEntry[] {
  const tiles = [tile, tile];
  if (isDragon(tile)) return [{ name: "Dragon Pair", kind: "points", value: 2, tiles }];
  if (!isWind(tile)) return [];
  const entries: ClassicalEntry[] = [];
  if (windOf(tile) === seatWind) entries.push({ name: "Seat Wind Pair", kind: "points", value: 2, tiles });
  if (windOf(tile) === prevalentWind) entries.push({ name: "Prevalent Wind Pair", kind: "points", value: 2, tiles });
  return entries;
}

function flowerEntries(flowers: readonly TileId[], seatWind: WindName): ClassicalEntry[] {
  if (flowers.length === 0) return [];
  const entries: ClassicalEntry[] = [{ name: "Flowers", kind: "points", value: 4 * flowers.length, tiles: [...flowers] }];
  const seat = Wind.indexOf(seatWind);
  const own = [SEASONS[seat]!, BLOOMS[seat]!];
  if (own.every((f) => flowers.includes(f))) entries.push({ name: "Own Flower and Season", kind: "doubles", value: 1, tiles: own });
  if (BLOOMS.every((f) => flowers.includes(f))) entries.push({ name: "All Flowers", kind: "doubles", value: 1, tiles: BLOOMS });
  if (SEASONS.every((f) => flowers.includes(f))) entries.push({ name: "All Seasons", kind: "doubles", value: 1, tiles: SEASONS });
  return entries;
}

/* Points for sets and the pair, and the doubles every hand earns from its sets and pair. */
function setEntries(sets: readonly ScoredGroup[], pair: TileId | null, seatWind: WindName, prevalentWind: WindName): ClassicalEntry[] {
  const entries: ClassicalEntry[] = [];
  for (const set of sets) {
    if (isTriplet(set)) entries.push({ name: setName(set), kind: "points", value: setPoints(set), tiles: tilesOf(set) });
  }
  if (pair !== null) entries.push(...pairEntries(pair, seatWind, prevalentWind));

  const triplets = sets.filter(isTriplet);
  const dragons = triplets.filter((s) => isDragon(s.tile));
  const winds = triplets.filter((s) => isWind(s.tile));
  for (const set of dragons) entries.push({ name: `${DRAGON_LABEL[dragonOf(set.tile)]} Dragon`, kind: "doubles", value: 1, tiles: tilesOf(set) });
  for (const set of winds) {
    if (windOf(set.tile) === seatWind) entries.push({ name: "Seat Wind", kind: "doubles", value: 1, tiles: tilesOf(set) });
    if (windOf(set.tile) === prevalentWind) entries.push({ name: "Prevalent Wind", kind: "doubles", value: 1, tiles: tilesOf(set) });
  }
  const concealed = triplets.filter((s) => !s.exposed);
  if (concealed.length >= 3) entries.push({ name: "Three Concealed Pengs", kind: "doubles", value: 1, tiles: concealed.flatMap(tilesOf) });
  const pairTiles = pair === null ? [] : [pair, pair];
  if (dragons.length === 2 && pair !== null && isDragon(pair)) {
    entries.push({ name: "Small Three Dragons", kind: "doubles", value: 1, tiles: [...dragons.flatMap(tilesOf), ...pairTiles] });
  }
  // A winning hand that is the limit hand never reaches here; one with a chi as its fourth set does.
  if (dragons.length === 3) entries.push({ name: LIMIT.greatThreeDragons, kind: "doubles", value: 2, tiles: dragons.flatMap(tilesOf) });
  if (winds.length === 3 && pair !== null && isWind(pair)) {
    entries.push({ name: "Small Four Winds", kind: "doubles", value: 1, tiles: [...winds.flatMap(tilesOf), ...pairTiles] });
  }
  if (winds.length === 4) entries.push({ name: LIMIT.greatFourWinds, kind: "doubles", value: 2, tiles: winds.flatMap(tilesOf) });
  return entries;
}

function summarize(entries: ClassicalEntry[], limit: number): ClassicalHandScore {
  const points = entries.filter((e) => e.kind === "points").reduce((sum, e) => sum + e.value, 0);
  const doubles = entries.filter((e) => e.kind === "doubles").reduce((sum, e) => sum + e.value, 0);
  const raw = points * 2 ** doubles;
  return { points, doubles, limitHand: null, raw, total: Math.min(raw, limit), entries };
}

function limitScore(name: string, tiles: TileId[], limit: number): ClassicalHandScore {
  return { points: 0, doubles: 0, limitHand: name, raw: limit, total: limit, entries: [{ name, kind: "limit", value: limit, tiles }] };
}

function physicalTiles(counts: ArrayLike<number>): TileId[] {
  const tiles: TileId[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) for (let n = 0; n < counts[tile]!; n++) tiles.push(tile);
  return tiles;
}

const suits = (tiles: readonly TileId[]) => new Set(tiles.filter((t) => !isHonor(t)).map(suitOf));

/* Losing hand: declared melds, a concealed peng for each tile held three or four times, and the
 * single pair that scores best. Chi score nothing, so no other grouping can do better. */
export function scoreClassicalLosingHand(input: ClassicalHandInput): ClassicalHandScore {
  const { concealed, melds, flowers, seatWind, prevalentWind, limit } = input;
  const sets: ScoredGroup[] = melds.map((m) => ({ type: m.kind, tile: Math.min(...m.tiles), exposed: m.exposed }));
  const rest = Array.from({ length: TILE_TYPE_COUNT }, (_, tile) => concealed[tile] ?? 0);
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (rest[tile]! >= 3) {
      sets.push({ type: "peng", tile, exposed: false });
      rest[tile]! -= 3;
    }
  }
  const pairs = [null, ...rest.flatMap((count, tile) => (count >= 2 && pairEntries(tile, seatWind, prevalentWind).length > 0 ? [tile] : []))];
  let best: ClassicalHandScore | null = null;
  for (const pair of pairs) {
    const score = summarize([...setEntries(sets, pair, seatWind, prevalentWind), ...flowerEntries(flowers, seatWind)], limit);
    if (!best || score.total > best.total || (score.total === best.total && score.raw > best.raw)) best = score;
  }
  return best!;
}

/* Pre-win concealed 1112345678999 of one suit, with no melds. */
function isNineGates(before: ArrayLike<number>, melds: readonly FixedMeld[]): boolean {
  if (melds.length > 0) return false;
  const pattern = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  for (let start = 0; start < 27; start += 9) {
    let match = true;
    for (let tile = 0; tile < TILE_TYPE_COUNT && match; tile++) {
      const want = tile >= start && tile < start + 9 ? pattern[tile - start]! : 0;
      if (before[tile] !== want) match = false;
    }
    if (match) return true;
  }
  return false;
}

/* One suit: pengs or gangs of 1 and 9, a pair of 2, 5 or 8, and a single copy of each other rank,
 * which forms the two chi. */
function isTwistingSnake(physical: Uint8Array): boolean {
  for (let start = 0; start < 27; start += 9) {
    const ranks = Array.from(physical.slice(start, start + 9));
    if (ranks.reduce((a, b) => a + b, 0) !== totalTileCount(physical)) continue;
    if (ranks[0]! < 3 || ranks[8]! < 3) continue;
    for (const pairRank of [1, 4, 7]) {
      const middle = ranks.slice(1, 8);
      if (middle.every((count, i) => count === (i + 1 === pairRank ? 2 : 1))) return true;
    }
  }
  return false;
}

/* Limit hands that depend on the tiles and the circumstances, not on how the hand is grouped. */
function conditionLimit(physical: Uint8Array, before: ArrayLike<number>, input: ClassicalHandInput, win: ClassicalWinContext): string | null {
  const tiles = physicalTiles(physical);
  if (win.heavenly) return LIMIT.heavenly;
  if (win.earthly) return LIMIT.earthly;
  if (win.dealerNinthWin) return LIMIT.nineWins;
  if (win.gangOnGang) return LIMIT.gangOnGang;
  if (win.selfDrawn && win.fromDeadWall && win.tile === PLUM_BLOSSOM_TILE) return LIMIT.plumBlossom;
  if (win.lastLiveTile && win.tile === MOON_TILE) return LIMIT.moon;
  if (win.robbingGang && win.tile === CARRYING_POLE_TILE) return LIMIT.carryingPole;
  if (input.melds.length === 0 && isThirteenOrphans(input.concealed)) return LIMIT.thirteenOrphans;
  if (isNineGates(before, input.melds)) return LIMIT.nineGates;
  if (tiles.every(isHonor)) return LIMIT.allHonors;
  if (tiles.every(isTerminal)) return LIMIT.allTerminals;
  if (tiles.every((t) => GREEN_TILES.has(t))) return LIMIT.allGreen;
  if (input.melds.filter((m) => m.kind === "gang").length === 4) return LIMIT.allGangs;
  if (isTwistingSnake(physical)) return LIMIT.twistingSnake;
  return null;
}

/* Limit hands judged on one grouping of the winning hand. */
function shapeLimit(sets: readonly ScoredGroup[], tiles: readonly TileId[], fullyConcealed: boolean, selfDrawn: boolean): string | null {
  const triplets = sets.filter(isTriplet);
  if (selfDrawn && triplets.length === 4 && triplets.every((s) => !s.exposed)) return LIMIT.hiddenTreasure;
  if (fullyConcealed && !tiles.some(isHonor) && suits(tiles).size === 1) return LIMIT.concealedPureSuit;
  if (triplets.length === 4 && triplets.filter((s) => isDragon(s.tile)).length === 3) return LIMIT.greatThreeDragons;
  if (triplets.filter((s) => isWind(s.tile)).length === 4) return LIMIT.greatFourWinds;
  return null;
}

/* Winning hand: the grouping and winning-tile placement with the highest capped total. A set
 * completed by a discard scores as exposed, but the hand still counts as fully concealed. */
export function scoreClassicalWinningHand(input: ClassicalHandInput): ClassicalHandScore | null {
  const win = input.win;
  if (!win) return null;
  const physical = physicalHandCounts({ concealed: input.concealed, melds: input.melds });
  if (!physical) return null;
  const decompositions = decomposeHand({ concealed: input.concealed, melds: input.melds });
  const orphans = input.melds.length === 0 && isThirteenOrphans(input.concealed);
  if (decompositions.length === 0 && !orphans) return null;
  const tiles = physicalTiles(physical);
  const before = Array.from({ length: TILE_TYPE_COUNT }, (_, t) => (input.concealed[t] ?? 0) - (t === win.tile ? 1 : 0));

  const conditional = conditionLimit(physical, before, input, win);
  if (conditional) return limitScore(conditional, tiles, input.limit);

  const fullyConcealed = input.melds.every((m) => !m.exposed);
  const handSuits = suits(tiles);
  const handLevel: ClassicalEntry[] = [{ name: "Going Out", kind: "points", value: 20, tiles: [win.tile] }];
  if (win.selfDrawn) handLevel.push({ name: "Winning Tile from the Wall", kind: "points", value: 2, tiles: [win.tile] });
  if (win.onlyPossibleTile) handLevel.push({ name: "Only Possible Tile", kind: "points", value: 2, tiles: [win.tile] });
  if (fullyConcealed) handLevel.push({ name: "Fully Concealed Hand", kind: "doubles", value: 1, tiles });
  if (handSuits.size === 1) {
    handLevel.push(tiles.some(isHonor)
      ? { name: "Mixed One Suit", kind: "doubles", value: 1, tiles }
      : { name: "All One Suit", kind: "doubles", value: 3, tiles });
  }
  if (tiles.every(isTerminalOrHonor)) handLevel.push({ name: "Mixed Orphans", kind: "doubles", value: 1, tiles });
  if (win.selfDrawn && win.fromDeadWall) handLevel.push({ name: "Win by Gang", kind: "doubles", value: 1, tiles: [win.tile] });
  if (win.lastLiveTile || win.lastDiscard) handLevel.push({ name: "Win by Last Catch", kind: "doubles", value: 1, tiles: [win.tile] });
  if (win.robbingGang) handLevel.push({ name: "Robbing the Gang", kind: "doubles", value: 1, tiles: [win.tile] });
  handLevel.push(...flowerEntries(input.flowers, input.seatWind));

  let best: ClassicalHandScore | null = null;
  for (const groups of decompositions) {
    groups.forEach((holder, index) => {
      if (holder.fixedIndex !== null || !groupTiles(holder).includes(win.tile)) return;
      const placed: ScoredGroup[] = groups.map((g, i) => ({ type: g.type, tile: g.tile, exposed: g.exposed || (i === index && !win.selfDrawn && g.type !== "pair") }));
      const sets = placed.filter((g) => g.type !== "pair");
      const pair = placed.find((g) => g.type === "pair")!.tile;
      const shape = shapeLimit(sets, tiles, fullyConcealed, win.selfDrawn);
      const score = shape
        ? limitScore(shape, tiles, input.limit)
        : summarize([...handLevel, ...placementEntries(holder, sets, pair, input)], input.limit);
      if (!best || score.total > best.total || (score.total === best.total && score.raw > best.raw)) best = score;
    });
  }
  return best;
}

function placementEntries(holder: HandGroup, sets: ScoredGroup[], pair: TileId, input: ClassicalHandInput): ClassicalEntry[] {
  const entries = setEntries(sets, pair, input.seatWind, input.prevalentWind);
  // Going-out points, including completing the pair, do not count against a zero-point hand.
  const scoring = entries.some((e) => e.kind === "points") || input.flowers.length > 0;
  if (!scoring) entries.push({ name: "Zero-Point Hand", kind: "doubles", value: 1, tiles: [] });
  if (holder.type === "pair") {
    entries.push({ name: "Completing the Pair", kind: "points", value: isTerminalOrHonor(holder.tile) ? 4 : 2, tiles: [holder.tile, holder.tile] });
  }
  if (sets.every(isTriplet)) entries.push({ name: "All Pengs", kind: "doubles", value: 1, tiles: sets.flatMap(tilesOf) });
  return entries;
}

function completesHand(concealed: ArrayLike<number>, melds: readonly FixedMeld[]): boolean {
  return decomposeHand({ concealed, melds }).length > 0 || (melds.length === 0 && isThirteenOrphans(concealed));
}

/* Whether exactly one tile type completes the pre-win concealed tiles. */
export function isOnlyPossibleTile(before: ArrayLike<number>, melds: readonly FixedMeld[]): boolean {
  const counts = Uint8Array.from(before);
  let completing = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (counts[tile]! >= 4) continue;
    counts[tile]!++;
    if (completesHand(counts, melds)) completing++;
    counts[tile]!--;
    if (completing > 1) return false;
  }
  return completing === 1;
}

/* East's ninth consecutive win, which scores the limit and passes the deal. */
export function isDealerNinthWin(state: GameState): boolean {
  return state.ruleset === "classical" && state.win?.seat === state.dealer && state.classical.dealerWins === 8;
}

/* Every seat's score for a won classical hand, indexed by seat; null otherwise. */
export function scoreClassicalHands(state: GameState): ClassicalHandScore[] | null {
  if (state.ruleset !== "classical" || state.phase !== "won" || !state.win || state.win.tile === null) return null;
  const { win } = state;
  const winningTile = win.tile!;
  return state.players.map((player, index) => {
    const seat = index as Seat;
    const base = {
      melds: player.melds,
      flowers: player.flowers,
      seatWind: seatWindOf(seat, state.dealer),
      prevalentWind: state.prevalentWind,
      limit: state.classical.limit,
    };
    if (seat !== win.seat) return scoreClassicalLosingHand({ ...base, concealed: player.concealed });
    const concealed = Uint8Array.from(player.concealed);
    if (win.type === "hu") concealed[winningTile]!++;
    const before = Uint8Array.from(concealed);
    before[winningTile]!--;
    const selfDrawn = win.type === "zimo";
    const fromDeadWall = selfDrawn && state.drawProvenance === "gang";
    const context: ClassicalWinContext = {
      tile: winningTile,
      selfDrawn,
      fromDeadWall,
      lastLiveTile: selfDrawn && win.lastCatch && !fromDeadWall,
      lastDiscard: !selfDrawn && !win.robbingGang && win.lastCatch,
      robbingGang: win.robbingGang,
      gangOnGang: win.byDoubleGang,
      heavenly: win.heavenly,
      earthly: win.earthly,
      dealerNinthWin: isDealerNinthWin(state),
      onlyPossibleTile: isOnlyPossibleTile(before, player.melds),
    };
    return scoreClassicalWinningHand({ ...base, concealed, win: context })!;
  });
}
