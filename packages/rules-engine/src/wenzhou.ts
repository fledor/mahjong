import { TileId, canStartChi, isSuited } from "./tiles.js";


export const WHITE_DRAGON: TileId = 33;

export function isWildcard(tile: TileId, jokerTile: TileId): boolean {
  return tile === jokerTile;
}

export type WenzhouDiscardKind = "real" | "joker" | "caishen";

export function wenzhouDiscardKind(tile: TileId, jokerTile: TileId): WenzhouDiscardKind {
  if (tile === jokerTile) return "joker";
  if (tile === WHITE_DRAGON) return "caishen";
  return "real";
}

export function wildcardCount(counts: ArrayLike<number>, jokerTile: TileId): number {
  return counts[jokerTile]!;
}

export function foldCaishen(
  counts: ArrayLike<number>,
  jokerTile: TileId,
): { working: Uint8Array; wildcards: number } {
  const working = Uint8Array.from(counts);
  const wildcards = working[jokerTile]!;
  working[jokerTile] = 0;
  if (jokerTile !== WHITE_DRAGON) {
    working[jokerTile] += working[WHITE_DRAGON]!;
  }
  working[WHITE_DRAGON] = 0;
  return { working, wildcards };
}

export function canCompleteWenzhouHand(
  counts: ArrayLike<number>,
  meldsNeeded: number,
  jokerTile: TileId,
  allowWildcardPair = true,
): boolean {
  const { working, wildcards } = foldCaishen(counts, jokerTile);
  return search(working, wildcards, meldsNeeded, true, allowWildcardPair);
}

export function usesPhysicalWildcard(counts: ArrayLike<number>, meldsNeeded: number, jokerTile: TileId): boolean {
  const { working } = foldCaishen(counts, jokerTile);
  return !search(Uint8Array.from(working), 0, meldsNeeded, true);
}

export function spendForIdentity(
  concealed: ArrayLike<number>,
  tile: TileId,
  count: number,
  jokerTile: TileId,
  restrictToReal = false,
): TileId[] | null {
  const real = Math.min(count, concealed[tile]!);
  const wildcards = wildcardTiles(concealed, count - real, jokerTile, tile, restrictToReal);
  if (wildcards === null) return null;
  return [...new Array<TileId>(real).fill(tile), ...wildcards];
}

function wildcardTiles(
  concealed: ArrayLike<number>,
  count: number,
  jokerTile: TileId,
  excludeTile: TileId | null,
  restrictToReal = false,
): TileId[] | null {
  if (count === 0) return [];
  if (restrictToReal) return null;
  const tiles: TileId[] = [];
  if (excludeTile === jokerTile) {
    if (jokerTile === WHITE_DRAGON) return null;
    const fromWhite = Math.min(count, concealed[WHITE_DRAGON]!);
    for (let i = 0; i < fromWhite; i++) tiles.push(WHITE_DRAGON);
    return fromWhite === count ? tiles : null;
  }
  const jokerAvailable = excludeTile === jokerTile ? 0 : concealed[jokerTile]!;
  const fromJoker = Math.min(count, jokerAvailable);
  for (let i = 0; i < fromJoker; i++) tiles.push(jokerTile);
  return fromJoker === count ? tiles : null;
}

function fillChiSlots(
  concealed: ArrayLike<number>,
  slots: TileId[],
  jokerTile: TileId,
  restrictToReal = false,
): TileId[] | null {
  if (slots.length === 0) return [];
  if (restrictToReal) return null;
  const whites = jokerTile === WHITE_DRAGON ? 0 : concealed[WHITE_DRAGON]!;
  const jokers = concealed[jokerTile]!;
  const result: TileId[] = [];
  let whiteLeft = whites;
  let jokerLeft = jokers;
  for (const slot of slots) {
    if (slot === jokerTile && whiteLeft > 0) {
      result.push(WHITE_DRAGON);
      whiteLeft--;
    } else if (jokerLeft > 0) {
      result.push(jokerTile);
      jokerLeft--;
    } else {
      return null;
    }
  }
  return result;
}

export function possibleWenzhouChis(
  concealed: ArrayLike<number>,
  tile: TileId,
  jokerTile: TileId,
  restrictToReal = false,
): TileId[][] {
  if (!isSuited(tile)) return [];
  const melds: TileId[][] = [];
  for (const start of [tile - 2, tile - 1, tile]) {
    if (start < 0 || !canStartChi(start)) continue;
    const members = [start, start + 1, start + 2];
    const missing = members.filter((m) => m !== tile && concealed[m]! <= 0);
    const fillers = fillChiSlots(concealed, missing, jokerTile, restrictToReal);
    if (fillers === null) continue;
    let nextFiller = 0;
    const meld = members.map((m) => (m === tile || concealed[m]! > 0 ? m : fillers[nextFiller++]!));
    melds.push(meld);
  }
  return melds;
}

export function wenzhouUniformClaimTargets(
  concealed: ArrayLike<number>,
  count: number,
  jokerTile: TileId,
  restrictToReal = false,
): TileId[] {
  const targets: TileId[] = [];
  for (let tile = 0; tile < concealed.length; tile++) {
    if (concealed[tile]! < 1) continue;
    if (spendForIdentity(concealed, tile, count - 1, jokerTile, restrictToReal) !== null) targets.push(tile);
  }
  return targets;
}

export function wenzhouUniformMelds(
  concealed: ArrayLike<number>,
  tile: TileId,
  jokerTile: TileId,
  kind: WenzhouDiscardKind,
  restrictToReal = false,
): TileId[][] {
  const melds: TileId[][] = [];
  const identities: { identity: TileId; discardFirst: boolean }[] =
    kind === "real"
      ? [{ identity: tile, discardFirst: true }]
      : kind === "joker"
        ? wenzhouUniformClaimTargets(concealed, 3, jokerTile, restrictToReal).map((identity) => ({
            identity,
            discardFirst: false,
          }))
        : [
            { identity: WHITE_DRAGON, discardFirst: true },
            { identity: jokerTile, discardFirst: false },
          ];

  for (const { identity, discardFirst } of identities) {
    const real = concealed[identity]!;
    const gang = spendForIdentity(concealed, identity, 3, jokerTile, restrictToReal);
    if (gang !== null) {
      melds.push(discardFirst ? [tile, ...gang] : [...gang, tile]);
    }
    const peng = spendForIdentity(concealed, identity, 2, jokerTile, restrictToReal);
    if (peng !== null && (gang === null || 2 - Math.min(2, real) < 3 - Math.min(3, real))) {
      melds.push(discardFirst ? [tile, ...peng] : [...peng, tile]);
    }
  }
  return melds;
}

export function possibleWenzhouChisFromWildcard(
  concealed: ArrayLike<number>,
  discardedWildcard: TileId,
  jokerTile: TileId,
  onlyJokerSlot = false,
  restrictToReal = false,
): TileId[][] {
  const melds: TileId[][] = [];
  for (let start = 0; start < concealed.length; start++) {
    if (!canStartChi(start)) continue;
    const members = [start, start + 1, start + 2];
    for (let wildcardSlot = 0; wildcardSlot < 3; wildcardSlot++) {
      if (onlyJokerSlot && members[wildcardSlot] !== jokerTile) continue;
      const others = members.filter((_, i) => i !== wildcardSlot);
      if (!others.some((m) => concealed[m]! > 0)) continue;
      const missing = others.filter((m) => concealed[m]! <= 0);
      const fillers = fillChiSlots(concealed, missing, jokerTile, restrictToReal);
      if (fillers === null) continue;
      let nextFiller = 0;
      const meld = members.map((m, i) =>
        i === wildcardSlot ? discardedWildcard : concealed[m]! > 0 ? m : fillers[nextFiller++]!,
      );
      melds.push(meld);
    }
  }
  return melds;
}

function search(
  counts: Uint8Array,
  wildcards: number,
  meldsNeeded: number,
  needPair: boolean,
  allowWildcardPair = true,
): boolean {
  const next = counts.findIndex((count) => count > 0);

  if (next === -1) {
    if (needPair && !allowWildcardPair) return false;
    return wildcards >= meldsNeeded * 3 + (needPair ? 2 : 0);
  }

  if (needPair) {
    if (counts[next]! >= 2) {
      counts[next]! -= 2;
      const ok = search(counts, wildcards, meldsNeeded, false, allowWildcardPair);
      counts[next]! += 2;
      if (ok) return true;
    }
    if (wildcards >= 1 && allowWildcardPair) {
      counts[next]! -= 1;
      const ok = search(counts, wildcards - 1, meldsNeeded, false, allowWildcardPair);
      counts[next]! += 1;
      if (ok) return true;
    }
  }

  if (meldsNeeded > 0) {
    for (let realUsed = Math.min(3, counts[next]!); realUsed >= 1; realUsed--) {
      const wildcardsNeeded = 3 - realUsed;
      if (wildcards < wildcardsNeeded) continue;
      counts[next]! -= realUsed;
      const ok = search(counts, wildcards - wildcardsNeeded, meldsNeeded - 1, needPair, allowWildcardPair);
      counts[next]! += realUsed;
      if (ok) return true;
    }

    for (const offset of [0, -1, -2]) {
      const start = offset + next;
      if (start < 0 || !canStartChi(start)) continue;
      const members = [start, start + 1, start + 2];
      const missing = members.filter((m) => m !== next && counts[m]! === 0);
      if (missing.length > wildcards) continue;
      const present = members.filter((m) => m === next || counts[m]! > 0);
      for (const m of present) counts[m]! -= 1;
      const ok = search(counts, wildcards - missing.length, meldsNeeded - 1, needPair, allowWildcardPair);
      for (const m of present) counts[m]! += 1;
      if (ok) return true;
    }
  }

  return false;
}

export function canCompleteWenzhouEightPairs(counts: ArrayLike<number>, jokerTile: TileId): boolean {
  const { working, wildcards } = foldCaishen(counts, jokerTile);
  return searchEightPairs(working, wildcards, 8, false);
}

export function eightPairsUsesPhysicalWildcard(counts: ArrayLike<number>, jokerTile: TileId): boolean {
  const { working } = foldCaishen(counts, jokerTile);
  return !searchEightPairs(Uint8Array.from(working), 0, 8, false);
}

function searchEightPairs(counts: Uint8Array, wildcards: number, groupsLeft: number, tripletUsed: boolean): boolean {
  const next = counts.findIndex((count) => count > 0);

  if (next === -1) {
    if (groupsLeft === 0) return tripletUsed;
    const tilesNeeded = tripletUsed ? groupsLeft * 2 : (groupsLeft - 1) * 2 + 3;
    return wildcards >= tilesNeeded;
  }
  if (groupsLeft === 0) return false;

  if (counts[next]! >= 2) {
    counts[next]! -= 2;
    const ok = searchEightPairs(counts, wildcards, groupsLeft - 1, tripletUsed);
    counts[next]! += 2;
    if (ok) return true;
  }
  if (counts[next]! >= 1 && wildcards >= 1) {
    counts[next]! -= 1;
    const ok = searchEightPairs(counts, wildcards - 1, groupsLeft - 1, tripletUsed);
    counts[next]! += 1;
    if (ok) return true;
  }
  if (!tripletUsed) {
    for (let realUsed = Math.min(3, counts[next]!); realUsed >= 1; realUsed--) {
      const wildcardsNeeded = 3 - realUsed;
      if (wildcards < wildcardsNeeded) continue;
      counts[next]! -= realUsed;
      const ok = searchEightPairs(counts, wildcards - wildcardsNeeded, groupsLeft - 1, true);
      counts[next]! += realUsed;
      if (ok) return true;
    }
  }
  return false;
}

export function isWenzhouAllTriplets(
  concealedMelds: number,
  exposedMeldKinds: readonly ("chi" | "peng" | "gang")[],
  concealed: ArrayLike<number>,
  winningTile: TileId | null,
  jokerTile: TileId,
): boolean {
  if (exposedMeldKinds.some((k) => k === "chi")) return false;
  const counts = Uint8Array.from(concealed);
  if (winningTile !== null) counts[winningTile]!++;
  if (counts[jokerTile]! > 0) return false;
  return searchAllTriplets(counts, concealedMelds, true);
}

function searchAllTriplets(counts: Uint8Array, meldsNeeded: number, needPair: boolean): boolean {
  const next = counts.findIndex((count) => count > 0);
  if (next === -1) return meldsNeeded === 0 && !needPair;

  if (needPair && counts[next]! >= 2) {
    counts[next]! -= 2;
    const ok = searchAllTriplets(counts, meldsNeeded, false);
    counts[next]! += 2;
    if (ok) return true;
  }
  if (meldsNeeded > 0 && counts[next]! >= 3) {
    counts[next]! -= 3;
    const ok = searchAllTriplets(counts, meldsNeeded - 1, needPair);
    counts[next]! += 3;
    if (ok) return true;
  }
  return false;
}
