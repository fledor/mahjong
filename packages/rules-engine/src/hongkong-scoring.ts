import { STANDARD_HAND_SIZE } from "./decomposition.js";
import { decomposeHand, groupTiles, isThirteenOrphans, physicalHandCounts, type FixedMeld, type HandGroup } from "./hand-structure.js";
import {
  FLOWER_START,
  TILE_TYPE_COUNT,
  Wind,
  dragonOf,
  isDragon,
  isTerminal,
  isTerminalOrHonor,
  isWind,
  totalTileCount,
  windOf,
  type DragonName,
  type TileId,
  type WindName,
} from "./tiles.js";

/* Hong Kong old-style fan scoring. Declared melds are never repartitioned, and a gang scores as a
 * peng. Great and Small Three Dragons and Small Four Winds replace the fan of their own honor
 * pengs; Win by Double Gang replaces the self-draw fan; Four Concealed Pengs replaces the All Pengs,
 * Zimo and Fully Concealed fan it implies. Seven Pairs is not a winning shape. */

export interface ScoringContext {
  seatWind: WindName;
  prevalentWind: WindName;
  selfDrawn: boolean;
  /* Null for a win without a winning tile, such as a flower win. */
  winningTile?: TileId | null;
  /* No meld was exposed. */
  fullyConcealed: boolean;
  gangCount?: number;
  /* 槓上自摸: self-draw on a gang replacement. */
  winByGang?: boolean;
  /* 搶槓 */
  robbingGang?: boolean;
  /* Self-draw on the replacement of a second consecutive gang. */
  winByDoubleGang?: boolean;
  /* 海底撈月 / 河底撈魚: the wall's last tile. */
  winByLastCatch?: boolean;
  /* 天糊 */
  heavenlyHand?: boolean;
  /* 地糊 */
  earthlyHand?: boolean;
  flowers?: readonly TileId[];
  noFlowersBonus?: boolean;
  consecutiveDealerBonus?: boolean;
  /* Consecutive hands the dealer has held the deal, including this one. */
  dealerStreak?: number;
}

export type FanValue = number | "limit";

export interface FanEntry {
  name: string;
  fan: FanValue;
  /* The physical tiles that earn the entry. */
  tiles: TileId[];
}

export interface HongKongScore {
  fan: FanValue;
  entries: FanEntry[];
}

const FAN = {
  allOneSuit: { name: "All One Suit", fan: 7 },
  mixedOneSuit: { name: "Mixed One Suit", fan: 3 },
  winByGang: { name: "Win by Gang", fan: 2 },
  selfDraw: { name: "Zimo (self-draw)", fan: 1 },
  robbingGang: { name: "Robbing the Gang", fan: 1 },
  winByLastCatch: { name: "Win by Last Catch", fan: 1 },
  fullyConcealed: { name: "Fully Concealed Hand", fan: 1 },
  noFlowers: { name: "No Flowers", fan: 1 },
  completeSeasons: { name: "Complete Seasons", fan: 2 },
  completeFlowers: { name: "Complete Flowers", fan: 2 },
  flower: { name: "Flower", fan: 1 },
  allChi: { name: "All Chi", fan: 1 },
  allPengs: { name: "All Pengs", fan: 3 },
  mixedOrphans: { name: "Mixed Orphans", fan: 1 },
  smallThreeDragons: { name: "Small Three Dragons", fan: 5 },
  greatThreeDragons: { name: "Great Three Dragons", fan: 8 },
  smallFourWinds: { name: "Small Four Winds", fan: 6 },
  winByDoubleGang: { name: "Win by Double Gang", fan: 8 },
  fourConcealedPengs: { name: "Four Concealed Pengs", fan: 8 },
  seatWind: { name: "Seat Wind", fan: 1 },
  prevalentWind: { name: "Prevalent Wind", fan: 1 },
} as const satisfies Record<string, { name: string; fan: number }>;

/* Fixed fan values shared with the reference table. */
export const FAN_VALUES: readonly { name: string; fan: number }[] = Object.values(FAN);

/* A seven-flower win, offered when its fan meets the table minimum. */
export const FLOWER_HAND = { name: "Flower Hand", fan: 3 } as const;

/* The automatic win on holding all eight flowers. */
export const EIGHT_IMMORTALS = { name: "Eight Immortals", fan: 8 } as const;

const LIMIT = {
  heavenlyHand: "Heavenly Hand",
  earthlyHand: "Earthly Hand",
  allGangs: "All Gangs",
  allTerminals: "All Terminals",
  allHonors: "All Honors",
  nineGates: "Nine Gates",
  greatFourWinds: "Great Four Winds",
  thirteenOrphans: "Thirteen Orphans",
} as const satisfies Record<string, string>;

export const LIMIT_HAND_NAMES: readonly string[] = Object.values(LIMIT);

const DRAGON_LABEL: Record<DragonName, string> = { zhong: "Red", fa: "Green", bai: "White" };

const SEASONS = [0, 1, 2, 3].map((i) => FLOWER_START + i);
const BLOOMS = [4, 5, 6, 7].map((i) => FLOWER_START + i);

function entry(def: { name: string; fan: number }, tiles: TileId[]): FanEntry {
  return { name: def.name, fan: def.fan, tiles };
}

function limit(name: string, tiles: TileId[]): HongKongScore {
  return { fan: "limit", entries: [{ name, fan: "limit", tiles }] };
}

function tilesOf(counts: ArrayLike<number>): TileId[] {
  const tiles: TileId[] = [];
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) for (let n = 0; n < counts[tile]!; n++) tiles.push(tile);
  return tiles;
}

const isTriplet = (group: HandGroup) => group.type === "peng" || group.type === "gang";
const setTiles = (groups: HandGroup[]) => groups.filter((g) => g.type !== "pair").flatMap(groupTiles);

/* A seat flower scores one fan unless its whole set is complete, which scores two. */
function flowerEntries(flowers: readonly TileId[] | undefined, seatWind: WindName): FanEntry[] {
  if (!flowers?.length) return [];
  const entries: FanEntry[] = [];
  const seatIndex = Wind.indexOf(seatWind);
  for (const [set, complete] of [[SEASONS, FAN.completeSeasons], [BLOOMS, FAN.completeFlowers]] as const) {
    if (set.every((f) => flowers.includes(f))) entries.push(entry(complete, [...set]));
    else if (flowers.includes(set[seatIndex]!)) entries.push(entry(FAN.flower, [set[seatIndex]!]));
  }
  return entries;
}

/* One fan for a dragon peng, and one each for a peng of the seat or prevalent wind. */
function honorPengEntries(tile: TileId, tiles: TileId[], context: Pick<ScoringContext, "seatWind" | "prevalentWind">): FanEntry[] {
  if (isDragon(tile)) return [{ name: `${DRAGON_LABEL[dragonOf(tile)]} Dragon`, fan: 1, tiles }];
  if (!isWind(tile)) return [];
  const entries: FanEntry[] = [];
  if (windOf(tile) === context.seatWind) entries.push(entry(FAN.seatWind, tiles));
  if (windOf(tile) === context.prevalentWind) entries.push(entry(FAN.prevalentWind, tiles));
  return entries;
}

export function scoreHongKongHand(
  counts: ArrayLike<number>,
  context: ScoringContext,
  fixedMelds: readonly FixedMeld[] = [],
): HongKongScore | null {
  const physical = physicalHandCounts({ concealed: counts, melds: fixedMelds });
  if (!physical || totalTileCount(counts) !== STANDARD_HAND_SIZE - 3 * fixedMelds.length) return null;
  const decompositions = decomposeHand({ concealed: counts, melds: fixedMelds });
  const thirteenOrphans = fixedMelds.length === 0 && isThirteenOrphans(counts);
  if (decompositions.length === 0 && !thirteenOrphans) return null;
  if (fixedMelds.length > 0) {
    context = {
      ...context,
      fullyConcealed: fixedMelds.every((meld) => !meld.exposed),
      gangCount: fixedMelds.filter((meld) => meld.kind === "gang").length,
    };
  }
  const allTiles = tilesOf(physical);
  const winningTiles = context.winningTile == null ? [] : [context.winningTile];

  if (context.heavenlyHand) return limit(LIMIT.heavenlyHand, allTiles);
  if (context.earthlyHand) return limit(LIMIT.earthlyHand, allTiles);
  if (thirteenOrphans) return limit(LIMIT.thirteenOrphans, allTiles);
  if (context.gangCount === 4) return limit(LIMIT.allGangs, setTiles(decompositions[0]!));
  if (allTiles.every(isTerminal)) return limit(LIMIT.allTerminals, allTiles);
  if (fixedMelds.length === 0 && isNineGates(physical)) return limit(LIMIT.nineGates, allTiles);
  if (allTiles.every((tile) => tile >= 27)) return limit(LIMIT.allHonors, allTiles);

  for (const groups of decompositions) {
    if (groups.filter((g) => isTriplet(g) && isWind(g.tile)).length === 4) return limit(LIMIT.greatFourWinds, setTiles(groups));
  }
  const handLevel = handLevelEntries(allTiles, winningTiles, context);
  let best: { fan: number; entries: FanEntry[] } | null = null;
  for (const groups of decompositions) {
    // A discard win leaves one peng exposed, so it scores as All Pengs instead.
    const concealedPengs = context.selfDrawn && context.fullyConcealed && groups.every((g) => g.type === "pair" || isTriplet(g));
    const implied: string[] = [FAN.selfDraw.name, FAN.fullyConcealed.name];
    const level = concealedPengs ? handLevel.filter((e) => !implied.includes(e.name)) : handLevel;
    const entries = [...level, ...decompositionEntries(groups, context, concealedPengs)];
    const fan = entries.reduce((sum, e) => sum + (e.fan as number), 0);
    if (!best || fan > best.fan) best = { fan, entries };
  }
  return best;
}

function handLevelEntries(allTiles: TileId[], winningTiles: TileId[], context: ScoringContext): FanEntry[] {
  const entries: FanEntry[] = [];
  const suits = new Set(allTiles.filter((tile) => tile < 27).map((tile) => Math.floor(tile / 9)));
  const hasHonors = allTiles.some((tile) => tile >= 27);
  if (suits.size === 1) entries.push(entry(hasHonors ? FAN.mixedOneSuit : FAN.allOneSuit, allTiles));
  if (context.winByDoubleGang) entries.push(entry(FAN.winByDoubleGang, winningTiles));
  else if (context.selfDrawn) entries.push(entry(context.winByGang ? FAN.winByGang : FAN.selfDraw, winningTiles));
  if (context.robbingGang) entries.push(entry(FAN.robbingGang, winningTiles));
  else if (context.winByLastCatch) entries.push(entry(FAN.winByLastCatch, winningTiles));
  if (context.fullyConcealed) entries.push(entry(FAN.fullyConcealed, allTiles));
  entries.push(...flowerEntries(context.flowers, context.seatWind));
  if (context.noFlowersBonus && !context.flowers?.length) entries.push(entry(FAN.noFlowers, []));
  if (context.consecutiveDealerBonus && (context.dealerStreak ?? 1) > 1) {
    entries.push({ name: "Consecutive Dealer", fan: context.dealerStreak! - 1, tiles: [] });
  }
  return entries;
}

function decompositionEntries(groups: HandGroup[], context: ScoringContext, concealedPengs: boolean): FanEntry[] {
  const sets = groups.filter((g) => g.type !== "pair");
  const pair = groups.find((g) => g.type === "pair")!;
  const dragonPengs = sets.filter((g) => isTriplet(g) && isDragon(g.tile));
  const entries: FanEntry[] = [];
  if (sets.every((g) => g.type === "chi")) entries.push(entry(FAN.allChi, setTiles(groups)));
  if (sets.every(isTriplet)) entries.push(entry(concealedPengs ? FAN.fourConcealedPengs : FAN.allPengs, setTiles(groups)));
  // A chi's `tile` is its lowest rank, so chis are excluded rather than tested for terminals.
  if (groups.every((g) => g.type !== "chi" && isTerminalOrHonor(g.tile))) entries.push(entry(FAN.mixedOrphans, groups.flatMap(groupTiles)));
  const windPengs = sets.filter((g) => isTriplet(g) && isWind(g.tile));
  const dragonHand = dragonPengs.length === 3 ? FAN.greatThreeDragons : dragonPengs.length === 2 && isDragon(pair.tile) ? FAN.smallThreeDragons : null;
  const smallFourWinds = windPengs.length === 3 && isWind(pair.tile);
  if (dragonHand) entries.push(entry(dragonHand, [...dragonPengs, ...(dragonHand === FAN.smallThreeDragons ? [pair] : [])].flatMap(groupTiles)));
  if (smallFourWinds) entries.push(entry(FAN.smallFourWinds, [...windPengs, pair].flatMap(groupTiles)));
  for (const group of sets.filter(isTriplet)) {
    if ((dragonHand && isDragon(group.tile)) || (smallFourWinds && isWind(group.tile))) continue;
    entries.push(...honorPengEntries(group.tile, groupTiles(group), context));
  }
  return entries;
}

/* 1112345678999 in one suit plus any single extra tile of the same suit. */
function isNineGates(counts: ArrayLike<number>): boolean {
  const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  for (let start = 0; start < 27; start += 9) {
    let extra = 0;
    let match = true;
    for (let tile = 0; tile < TILE_TYPE_COUNT && match; tile++) {
      const count = counts[tile]!;
      if (tile >= start && tile < start + 9) {
        const b = base[tile - start]!;
        if (count < b || count > b + 1) match = false;
        else if (count === b + 1) extra++;
      } else if (count !== 0) match = false;
    }
    if (match && extra === 1) return true;
  }
  return false;
}

/* Fan already guaranteed by exposed melds and revealed flowers. The dragon and wind hands that
 * replace honor-peng fan always score more, so the sum never overstates the final score. */
export function lockedInFan(
  melds: readonly Pick<FixedMeld, "kind" | "tiles">[],
  flowers: readonly TileId[],
  seatWind: WindName,
  prevalentWind: WindName,
): { fan: number; entries: FanEntry[] } {
  const entries = [
    ...melds.filter((m) => m.kind !== "chi").flatMap((m) => honorPengEntries(m.tiles[0]!, [...m.tiles], { seatWind, prevalentWind })),
    ...flowerEntries(flowers, seatWind),
  ];
  return { fan: entries.reduce((sum, e) => sum + (e.fan as number), 0), entries };
}
