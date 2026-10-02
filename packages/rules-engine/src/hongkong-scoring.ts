import { decomposeHand, physicalHandCounts, isThirteenOrphans, type FixedMeld } from "./hand-structure.js";
import { Meld, STANDARD_HAND_SIZE } from "./decomposition.js";
import {
  FLOWER_START,
  TILE_TYPE_COUNT,
  DragonName,
  TileId,
  WindName,
  dragonOf,
  isDragon,
  isTerminal,
  isTerminalOrHonor,
  isWind,
  totalTileCount,
  windOf,
} from "./tiles.js";


export interface ScoringContext {
  seatWind: WindName;
  prevalentWind: WindName;
  selfDrawn: boolean;
  fullyConcealed: boolean;
  gangCount?: number;
  winByGang?: boolean;
  robbingGang?: boolean;
  winByDoubleGang?: boolean;
  winByLastCatch?: boolean;
  heavenlyHand?: boolean;
  earthlyHand?: boolean;
  flowers?: number[];
  noFlowersBonus?: boolean;
  consecutiveDealerBonus?: boolean;
  dealerStreak?: number;
}

export type FanValue = number | "limit";

export interface FanEntry {
  name: string;
  fan: FanValue;
}

export interface HongKongScore {
  fan: FanValue;
  entries: FanEntry[];
}

const FAN = {
  allOneSuit: { name: "All One Suit", fan: 7 },
  mixedOneSuit: { name: "Mixed One Suit", fan: 3 },
  winByGang: { name: "Win by Gang", fan: 2 },
  selfPick: { name: "Zimo (self-draw)", fan: 1 },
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
  seatWind: { name: "Seat Wind", fan: 1 },
  prevalentWind: { name: "Prevalent Wind", fan: 1 },
} as const satisfies Record<string, { name: string; fan: number }>;

export const FAN_VALUES: readonly { name: string; fan: number }[] = Object.values(FAN);

/* A seven-flower win, offered when its fan meets the table minimum. */
export const FLOWER_HAND = { name: "Flower Hand", fan: 3 } as const;

const LIMIT = {
  heavenlyHand: "Heavenly Hand",
  earthlyHand: "Earthly Hand",
  allGangs: "All Gangs",
  allTerminals: "All Terminals",
  allHonors: "All Honors",
  nineGates: "Nine Gates",
  fourConcealedPengs: "Four Concealed Pengs",
  greatThreeDragons: "Great Three Dragons",
  greatFourWinds: "Great Four Winds",
  smallFourWinds: "Small Four Winds",
  thirteenOrphans: "Thirteen Orphans",
  winByDoubleGang: "Win by Double Gang",
} as const satisfies Record<string, string>;

export const LIMIT_HAND_NAMES: readonly string[] = Object.values(LIMIT);

export function scoreHongKongHand(
  counts: ArrayLike<number>,
  context: ScoringContext,
  fixedMelds: readonly FixedMeld[] = [],
): HongKongScore | null {
  const physical = physicalHandCounts({ concealed: counts, melds: fixedMelds });
  if (!physical || totalTileCount(counts) !== STANDARD_HAND_SIZE - 3 * fixedMelds.length) return null;
  const decompositions = decomposeHand({ concealed: counts, melds: fixedMelds }).map(groups =>
    groups.map(group => ({ type: group.type === "gang" ? "peng" as const : group.type, tile: group.tile })),
  );
  const special = fixedMelds.length === 0 ? scoreSpecialShape(counts) : null;
  if (decompositions.length === 0 && !special) return null;
  if (fixedMelds.length > 0) context = {
    ...context,
    fullyConcealed: fixedMelds.every(meld => !meld.exposed),
    gangCount: fixedMelds.filter(meld => meld.kind === "gang").length,
  };
  counts = physical;

  if (context.heavenlyHand) {
    return { fan: "limit", entries: [{ name: LIMIT.heavenlyHand, fan: "limit" }] };
  }
  if (context.earthlyHand) {
    return { fan: "limit", entries: [{ name: LIMIT.earthlyHand, fan: "limit" }] };
  }
  if (context.winByDoubleGang) {
    return { fan: "limit", entries: [{ name: LIMIT.winByDoubleGang, fan: "limit" }] };
  }

  if (special) return special;

  if (context.gangCount === 4) {
    return { fan: "limit", entries: [{ name: LIMIT.allGangs, fan: "limit" }] };
  }

  if (isAllTerminals(counts)) {
    return { fan: "limit", entries: [{ name: LIMIT.allTerminals, fan: "limit" }] };
  }
  if (fixedMelds.length === 0 && isNineGates(counts)) {
    return { fan: "limit", entries: [{ name: LIMIT.nineGates, fan: "limit" }] };
  }
  if (isAllHonors(counts)) {
    return { fan: "limit", entries: [{ name: LIMIT.allHonors, fan: "limit" }] };
  }


  for (const melds of decompositions) {
    const limitName = scoreDragonWindLimit(melds);
    if (limitName) {
      return { fan: "limit", entries: [{ name: limitName, fan: "limit" }] };
    }
  }

  if (context.selfDrawn && context.fullyConcealed && (context.gangCount ?? 0) === 0 && isAllPengs(counts)) {
    return { fan: "limit", entries: [{ name: LIMIT.fourConcealedPengs, fan: "limit" }] };
  }

  const handLevelEntries = scoreHandLevel(counts, context);

  let best: { fan: number; entries: FanEntry[] } | null = null;
  for (const melds of decompositions) {
    const entries = [...handLevelEntries, ...scoreDecomposition(melds, context)];
    const fan = entries.reduce((sum, entry) => sum + (entry.fan as number), 0);
    if (!best || fan > best.fan) best = { fan, entries };
  }
  return best;
}

function scoreHandLevel(counts: ArrayLike<number>, context: ScoringContext): FanEntry[] {
  const entries: FanEntry[] = [];

  const suitsPresent = new Set<string>();
  let hasHonors = false;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (counts[tile]! === 0) continue;
    if (tile < 27) suitsPresent.add(tile < 9 ? "w" : tile < 18 ? "t" : "o");
    else hasHonors = true;
  }
  if (suitsPresent.size === 1 && !hasHonors) {
    entries.push(FAN.allOneSuit);
  } else if (suitsPresent.size === 1 && hasHonors) {
    entries.push(FAN.mixedOneSuit);
  }

  if (context.selfDrawn) {
    if (context.winByGang) entries.push(FAN.winByGang);
    else entries.push(FAN.selfPick);
  }
  if (context.robbingGang) entries.push(FAN.robbingGang);
  else if (context.winByLastCatch) entries.push(FAN.winByLastCatch);
  if (context.fullyConcealed) entries.push(FAN.fullyConcealed);

  entries.push(...scoreFlowers(context.flowers, context.seatWind));
  if (context.noFlowersBonus && (!context.flowers || context.flowers.length === 0)) {
    entries.push(FAN.noFlowers);
  }
  if (context.consecutiveDealerBonus && (context.dealerStreak ?? 1) > 1) {
    entries.push({ name: "Consecutive Dealer", fan: context.dealerStreak! - 1 });
  }

  return entries;
}

const SEAT_ORDER: WindName[] = ["dong", "nan", "xi", "bei"];

function scoreFlowers(flowers: number[] | undefined, seatWind: WindName): FanEntry[] {
  if (!flowers || flowers.length === 0) return [];
  const entries: FanEntry[] = [];
  const has = (f: number) => flowers.includes(f);
  const seasons = [0, 1, 2, 3].map((i) => FLOWER_START + i);
  const blooms = [4, 5, 6, 7].map((i) => FLOWER_START + i);
  const hasAllSeasons = seasons.every(has);
  const hasAllFlowers = blooms.every(has);
  if (hasAllSeasons) entries.push(FAN.completeSeasons);
  if (hasAllFlowers) entries.push(FAN.completeFlowers);
  const seatIndex = SEAT_ORDER.indexOf(seatWind);
  for (let i = 0; i < seasons.length; i++) {
    if (has(seasons[i]!) && !hasAllSeasons && i === seatIndex) {
      entries.push(FAN.flower);
    }
  }
  for (let i = 0; i < blooms.length; i++) {
    if (has(blooms[i]!) && !hasAllFlowers && i === seatIndex) {
      entries.push(FAN.flower);
    }
  }
  return entries;
}

function scoreDragonWindLimit(melds: Meld[]): string | null {
  const groups = melds.filter((meld) => meld.type !== "pair");
  const dragonPengs = groups.filter((meld) => meld.type === "peng" && isDragon(meld.tile));
  const windPengs = groups.filter((meld) => meld.type === "peng" && isWind(meld.tile));

  if (dragonPengs.length === 3) return LIMIT.greatThreeDragons;
  if (windPengs.length === 4) return LIMIT.greatFourWinds;

  const isSmallFourWinds =
    windPengs.length === 3 &&
    melds.some(
      (meld) =>
        meld.type === "pair" &&
        isWind(meld.tile) &&
        !windPengs.some((peng) => peng.tile === meld.tile),
    );
  if (isSmallFourWinds) return LIMIT.smallFourWinds;

  return null;
}

function scoreDecomposition(melds: Meld[], context: ScoringContext): FanEntry[] {
  const groups = melds.filter((meld) => meld.type !== "pair");
  const dragonPengs = groups.filter((meld) => meld.type === "peng" && isDragon(meld.tile));
  const windPengs = groups.filter((meld) => meld.type === "peng" && isWind(meld.tile));

  const isSmallThreeDragons =
    dragonPengs.length === 2 &&
    melds.some(
      (meld) =>
        meld.type === "pair" &&
        isDragon(meld.tile) &&
        !dragonPengs.some((peng) => peng.tile === meld.tile),
    );

  const entries: FanEntry[] = [];

  if (groups.every((meld) => meld.type === "chi")) {
    entries.push(FAN.allChi);
  }
  if (groups.every((meld) => meld.type === "peng")) {
    entries.push(FAN.allPengs);
  }
  if (melds.every((meld) => meld.type !== "chi" && isTerminalOrHonor(meld.tile))) {
    entries.push(FAN.mixedOrphans);
  }

  if (isSmallThreeDragons) {
    entries.push(FAN.smallThreeDragons);
  } else {
    for (const meld of dragonPengs) {
      entries.push({ name: `${DRAGON_LABEL[dragonOf(meld.tile)]} Dragon`, fan: 1 });
    }
  }

  for (const meld of windPengs) {
    const wind = windOf(meld.tile);
    if (wind === context.seatWind) entries.push(FAN.seatWind);
    if (wind === context.prevalentWind) entries.push(FAN.prevalentWind);
  }

  return entries;
}

function isNineGates(counts: ArrayLike<number>): boolean {
  const base = [3, 1, 1, 1, 1, 1, 1, 1, 3];
  for (let start = 0; start < 27; start += 9) {
    let extra = 0;
    let match = true;
    for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
      const count = counts[tile]!;
      if (tile >= start && tile < start + 9) {
        const b = base[tile - start]!;
        if (count < b || count > b + 1) {
          match = false;
          break;
        }
        if (count === b + 1) extra++;
      } else if (count !== 0) {
        match = false;
        break;
      }
    }
    if (match && extra === 1) return true;
  }
  return false;
}

function isAllHonors(counts: ArrayLike<number>): boolean {
  for (let tile = 0; tile < 27; tile++) {
    if (counts[tile]! > 0) return false;
  }
  return true;
}

function isAllTerminals(counts: ArrayLike<number>): boolean {
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    if (counts[tile]! === 0) continue;
    if (!isTerminal(tile)) return false;
  }
  return true;
}

function isAllPengs(counts: ArrayLike<number>): boolean {
  let pengs = 0;
  let pairs = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = counts[tile]!;
    if (count === 0) continue;
    if (count === 3) pengs++;
    else if (count === 2) pairs++;
    else return false;
  }
  return pengs === 4 && pairs === 1;
}

function scoreSpecialShape(counts: ArrayLike<number>): HongKongScore | null {
  return isThirteenOrphans(counts)
    ? { fan: "limit", entries: [{ name: LIMIT.thirteenOrphans, fan: "limit" }] }
    : null;
}

const DRAGON_LABEL: Record<DragonName, string> = {
  zhong: "Red",
  fa: "Green",
  bai: "White",
};

export interface LockedInEntry {
  name: string;
  fan: number;
  tiles: TileId[];
}

export function lockedInFan(
  melds: { kind: "chi" | "peng" | "gang"; tiles: TileId[] }[],
  flowers: TileId[],
  seatWind: WindName,
  prevalentWind: WindName,
): { fan: number; entries: LockedInEntry[] } {
  const entries: LockedInEntry[] = [];

  for (const meld of melds) {
    if (meld.kind === "chi") continue;
    const tile = meld.tiles[0]!;
    if (isDragon(tile)) {
      entries.push({ name: `${DRAGON_LABEL[dragonOf(tile)]} Dragon`, fan: 1, tiles: meld.tiles });
    } else if (isWind(tile)) {
      const wind = windOf(tile);
      if (wind === seatWind) entries.push({ name: FAN.seatWind.name, fan: FAN.seatWind.fan, tiles: meld.tiles });
      if (wind === prevalentWind) {
        entries.push({ name: FAN.prevalentWind.name, fan: FAN.prevalentWind.fan, tiles: meld.tiles });
      }
    }
  }

  const has = (f: number) => flowers.includes(f);
  const seasons = [0, 1, 2, 3].map((i) => FLOWER_START + i);
  const blooms = [4, 5, 6, 7].map((i) => FLOWER_START + i);
  const hasAllSeasons = seasons.every(has);
  const hasAllFlowers = blooms.every(has);
  if (hasAllSeasons) entries.push({ name: FAN.completeSeasons.name, fan: FAN.completeSeasons.fan, tiles: seasons });
  if (hasAllFlowers) entries.push({ name: FAN.completeFlowers.name, fan: FAN.completeFlowers.fan, tiles: blooms });
  const seatIndex = SEAT_ORDER.indexOf(seatWind);
  for (let i = 0; i < seasons.length; i++) {
    if (has(seasons[i]!) && !hasAllSeasons && i === seatIndex) {
      entries.push({ name: FAN.flower.name, fan: FAN.flower.fan, tiles: [seasons[i]!] });
    }
  }
  for (let i = 0; i < blooms.length; i++) {
    if (has(blooms[i]!) && !hasAllFlowers && i === seatIndex) {
      entries.push({ name: FAN.flower.name, fan: FAN.flower.fan, tiles: [blooms[i]!] });
    }
  }

  const fan = entries.reduce((sum, e) => sum + e.fan, 0);
  return { fan, entries };
}
