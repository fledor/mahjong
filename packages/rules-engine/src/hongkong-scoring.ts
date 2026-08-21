import { decomposeStandardHand, Meld, STANDARD_HAND_SIZE } from "./decomposition.js";
import {
  FLOWER_START,
  TILE_TYPE_COUNT,
  DragonName,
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
  kongCount?: number;
  winByKong?: boolean;
  robbingKong?: boolean;
  winByDoubleKong?: boolean;
  winByLastCatch?: boolean;
  heavenlyHand?: boolean;
  earthlyHand?: boolean;
  flowers?: number[];
  noFlowersBonus?: boolean;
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

export function scoreHongKongHand(
  counts: ArrayLike<number>,
  context: ScoringContext,
): HongKongScore | null {
  if (totalTileCount(counts) !== STANDARD_HAND_SIZE) return null;

  if (context.heavenlyHand) {
    return { fan: "limit", entries: [{ name: "Heavenly Hand", fan: "limit" }] };
  }
  if (context.earthlyHand) {
    return { fan: "limit", entries: [{ name: "Earthly Hand", fan: "limit" }] };
  }
  if (context.winByDoubleKong) {
    return { fan: "limit", entries: [{ name: "Win by Double Kong", fan: "limit" }] };
  }

  const special = scoreSpecialShape(counts);
  if (special) return special;

  if (context.kongCount === 4) {
    return { fan: "limit", entries: [{ name: "All Kongs", fan: "limit" }] };
  }

  if (isAllTerminals(counts)) {
    return { fan: "limit", entries: [{ name: "All Terminals", fan: "limit" }] };
  }
  if (isNineGates(counts)) {
    return { fan: "limit", entries: [{ name: "Nine Gates", fan: "limit" }] };
  }
  if (isAllHonors(counts)) {
    return { fan: "limit", entries: [{ name: "All Honors", fan: "limit" }] };
  }

  const decompositions = decomposeStandardHand(counts);
  if (decompositions.length === 0) return null;

  for (const melds of decompositions) {
    const limitName = scoreDragonWindLimit(melds);
    if (limitName) {
      return { fan: "limit", entries: [{ name: limitName, fan: "limit" }] };
    }
  }

  if (context.selfDrawn && context.fullyConcealed && (context.kongCount ?? 0) === 0 && isAllPungs(counts)) {
    return { fan: "limit", entries: [{ name: "Kaan Kaan Hand", fan: "limit" }] };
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
    entries.push({ name: "All One Suit", fan: 7 });
  } else if (suitsPresent.size === 1 && hasHonors) {
    entries.push({ name: "Mixed One Suit", fan: 3 });
  }

  if (context.selfDrawn) {
    if (context.winByKong) entries.push({ name: "Win by Kong", fan: 2 });
    else entries.push({ name: "Self-Pick", fan: 1 });
  }
  if (context.robbingKong) entries.push({ name: "Robbing the Kong", fan: 1 });
  else if (context.winByLastCatch) entries.push({ name: "Win by Last Catch", fan: 1 });
  if (context.fullyConcealed) entries.push({ name: "Fully Concealed Hand", fan: 1 });

  entries.push(...scoreFlowers(context.flowers, context.seatWind));
  if (context.noFlowersBonus && (!context.flowers || context.flowers.length === 0)) {
    entries.push({ name: "No Flowers", fan: 1 });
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
  if (hasAllSeasons) entries.push({ name: "Complete Seasons", fan: 2 });
  if (hasAllFlowers) entries.push({ name: "Complete Flowers", fan: 2 });
  const seatIndex = SEAT_ORDER.indexOf(seatWind);
  for (let i = 0; i < seasons.length; i++) {
    if (has(seasons[i]!) && !hasAllSeasons && i === seatIndex) {
      entries.push({ name: "Flower", fan: 1 });
    }
  }
  for (let i = 0; i < blooms.length; i++) {
    if (has(blooms[i]!) && !hasAllFlowers && i === seatIndex) {
      entries.push({ name: "Flower", fan: 1 });
    }
  }
  return entries;
}

function scoreDragonWindLimit(melds: Meld[]): string | null {
  const groups = melds.filter((meld) => meld.type !== "pair");
  const dragonPungs = groups.filter((meld) => meld.type === "pung" && isDragon(meld.tile));
  const windPungs = groups.filter((meld) => meld.type === "pung" && isWind(meld.tile));

  if (dragonPungs.length === 3) return "Great Three Dragons";
  if (windPungs.length === 4) return "Great Four Winds";

  const isSmallFourWinds =
    windPungs.length === 3 &&
    melds.some(
      (meld) =>
        meld.type === "pair" &&
        isWind(meld.tile) &&
        !windPungs.some((pung) => pung.tile === meld.tile),
    );
  if (isSmallFourWinds) return "Small Four Winds";

  return null;
}

function scoreDecomposition(melds: Meld[], context: ScoringContext): FanEntry[] {
  const groups = melds.filter((meld) => meld.type !== "pair");
  const dragonPungs = groups.filter((meld) => meld.type === "pung" && isDragon(meld.tile));
  const windPungs = groups.filter((meld) => meld.type === "pung" && isWind(meld.tile));

  const isSmallThreeDragons =
    dragonPungs.length === 2 &&
    melds.some(
      (meld) =>
        meld.type === "pair" &&
        isDragon(meld.tile) &&
        !dragonPungs.some((pung) => pung.tile === meld.tile),
    );

  const entries: FanEntry[] = [];

  if (groups.every((meld) => meld.type === "chow")) {
    entries.push({ name: "All Chow", fan: 1 });
  }
  if (groups.every((meld) => meld.type === "pung")) {
    entries.push({ name: "All Pungs", fan: 3 });
  }
  if (melds.every((meld) => meld.type !== "chow" && isTerminalOrHonor(meld.tile))) {
    entries.push({ name: "Mixed Orphans", fan: 1 });
  }

  if (isSmallThreeDragons) {
    entries.push({ name: "Small Three Dragons", fan: 5 });
  } else {
    for (const meld of dragonPungs) {
      entries.push({ name: `${DRAGON_LABEL[dragonOf(meld.tile)]} Dragon`, fan: 1 });
    }
  }

  for (const meld of windPungs) {
    const wind = windOf(meld.tile);
    const isSeat = wind === context.seatWind;
    const isPrevalent = wind === context.prevalentWind;
    if (isSeat && isPrevalent) entries.push({ name: "Double Wind", fan: 2 });
    else if (isSeat) entries.push({ name: "Seat Wind", fan: 1 });
    else if (isPrevalent) entries.push({ name: "Prevalent Wind", fan: 1 });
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

function isAllPungs(counts: ArrayLike<number>): boolean {
  let pungs = 0;
  let pairs = 0;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = counts[tile]!;
    if (count === 0) continue;
    if (count === 3) pungs++;
    else if (count === 2) pairs++;
    else return false;
  }
  return pungs === 4 && pairs === 1;
}

function scoreSpecialShape(counts: ArrayLike<number>): HongKongScore | null {
  if (totalTileCount(counts) !== STANDARD_HAND_SIZE) return null;

  let distinctTypes = 0;
  let allPairs = true;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = counts[tile]!;
    if (count === 0) continue;
    distinctTypes++;
    if (count !== 2) allPairs = false;
  }
  if (distinctTypes === 7 && allPairs) {
    return { fan: 4, entries: [{ name: "Seven Pairs", fan: 4 }] };
  }

  let terminalOrHonorTypes = 0;
  let duplicated = false;
  let allTerminalOrHonor = true;
  for (let tile = 0; tile < TILE_TYPE_COUNT; tile++) {
    const count = counts[tile]!;
    if (count === 0) continue;
    if (!isTerminalOrHonor(tile)) {
      allTerminalOrHonor = false;
      break;
    }
    terminalOrHonorTypes++;
    if (count === 2) duplicated = true;
    else if (count > 2) {
      allTerminalOrHonor = false;
      break;
    }
  }
  if (allTerminalOrHonor && terminalOrHonorTypes === 13 && duplicated) {
    return { fan: "limit", entries: [{ name: "Thirteen Orphans", fan: "limit" }] };
  }

  return null;
}

const DRAGON_LABEL: Record<DragonName, string> = {
  zhong: "Red",
  fa: "Green",
  bai: "White",
};
