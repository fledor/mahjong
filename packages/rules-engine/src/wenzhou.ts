import { TileId, canStartChi, isSuited } from "./tiles.js";

export const WHITE_DRAGON: TileId = 33;

export function isWildcard(tile: TileId, jokerTile: TileId): boolean {
  return tile === jokerTile || tile === WHITE_DRAGON;
}

export function wildcardCount(counts: ArrayLike<number>, jokerTile: TileId): number {
  if (jokerTile === WHITE_DRAGON) return counts[WHITE_DRAGON]!;
  return counts[jokerTile]! + counts[WHITE_DRAGON]!;
}

export function canCompleteWenzhouHand(
  counts: ArrayLike<number>,
  meldsNeeded: number,
  jokerTile: TileId,
): boolean {
  const wildcards = wildcardCount(counts, jokerTile);
  const working = Uint8Array.from(counts);
  working[jokerTile] = 0;
  working[WHITE_DRAGON] = 0;
  return search(working, wildcards, meldsNeeded, true);
}

export function spendForIdentity(
  concealed: ArrayLike<number>,
  tile: TileId,
  count: number,
  jokerTile: TileId,
): TileId[] | null {
  const real = Math.min(count, concealed[tile]!);
  const wildcards = wildcardTiles(concealed, count - real, jokerTile, tile);
  if (wildcards === null) return null;
  return [...new Array<TileId>(real).fill(tile), ...wildcards];
}

function wildcardTiles(
  concealed: ArrayLike<number>,
  count: number,
  jokerTile: TileId,
  excludeTile: TileId | null,
): TileId[] | null {
  if (count === 0) return [];
  const tiles: TileId[] = [];
  const jokerAvailable = excludeTile === jokerTile ? 0 : concealed[jokerTile]!;
  const fromJoker = Math.min(count, jokerAvailable);
  for (let i = 0; i < fromJoker; i++) tiles.push(jokerTile);
  let remaining = count - fromJoker;
  if (remaining > 0 && jokerTile !== WHITE_DRAGON) {
    const whiteAvailable = excludeTile === WHITE_DRAGON ? 0 : concealed[WHITE_DRAGON]!;
    const fromWhite = Math.min(remaining, whiteAvailable);
    for (let i = 0; i < fromWhite; i++) tiles.push(WHITE_DRAGON);
    remaining -= fromWhite;
  }
  return remaining === 0 ? tiles : null;
}

export function possibleWenzhouChis(
  concealed: ArrayLike<number>,
  tile: TileId,
  jokerTile: TileId,
): TileId[][] {
  if (!isSuited(tile)) return [];
  const melds: TileId[][] = [];
  for (const start of [tile - 2, tile - 1, tile]) {
    if (start < 0 || !canStartChi(start)) continue;
    const members = [start, start + 1, start + 2];
    const missingCount = members.filter((m) => m !== tile && concealed[m]! <= 0).length;
    const wildcards = wildcardTiles(concealed, missingCount, jokerTile, tile);
    if (wildcards === null) continue;
    let nextWildcard = 0;
    const meld = members.map((m) => (m === tile || concealed[m]! > 0 ? m : wildcards[nextWildcard++]!));
    melds.push(meld);
  }
  return melds;
}

export function wenzhouUniformClaimTargets(
  concealed: ArrayLike<number>,
  count: number,
  jokerTile: TileId,
): TileId[] {
  const targets: TileId[] = [];
  for (let tile = 0; tile < concealed.length; tile++) {
    if (concealed[tile]! < 1) continue;
    if (spendForIdentity(concealed, tile, count - 1, jokerTile) !== null) targets.push(tile);
  }
  return targets;
}

export function wenzhouUniformMelds(
  concealed: ArrayLike<number>,
  tile: TileId,
  jokerTile: TileId,
  fromWildcard: boolean,
): TileId[][] {
  const melds: TileId[][] = [];
  const identities = fromWildcard
    ? wenzhouUniformClaimTargets(concealed, 3, jokerTile)
    : spendForIdentity(concealed, tile, 2, jokerTile) !== null
      ? [tile]
      : [];

  for (const identity of identities) {
    const real = concealed[identity]!;
    const gang = spendForIdentity(concealed, identity, 3, jokerTile);
    if (gang !== null) {
      melds.push(fromWildcard ? [...gang, tile] : [tile, ...gang]);
    }
    const peng = spendForIdentity(concealed, identity, 2, jokerTile);
    if (peng !== null && (gang === null || 2 - Math.min(2, real) < 3 - Math.min(3, real))) {
      melds.push(fromWildcard ? [...peng, tile] : [tile, ...peng]);
    }
  }
  return melds;
}

export function possibleWenzhouChisFromWildcard(
  concealed: ArrayLike<number>,
  discardedWildcard: TileId,
  jokerTile: TileId,
): TileId[][] {
  const melds: TileId[][] = [];
  for (let start = 0; start < concealed.length; start++) {
    if (!canStartChi(start)) continue;
    const members = [start, start + 1, start + 2];
    for (let wildcardSlot = 0; wildcardSlot < 3; wildcardSlot++) {
      const others = members.filter((_, i) => i !== wildcardSlot);
      if (!others.some((m) => concealed[m]! > 0)) continue;
      const missing = others.filter((m) => concealed[m]! <= 0);
      const wildcards = wildcardTiles(concealed, missing.length, jokerTile, null);
      if (wildcards === null) continue;
      let nextWildcard = 0;
      const meld = members.map((m, i) =>
        i === wildcardSlot ? discardedWildcard : concealed[m]! > 0 ? m : wildcards[nextWildcard++]!,
      );
      melds.push(meld);
    }
  }
  return melds;
}

function search(counts: Uint8Array, wildcards: number, meldsNeeded: number, needPair: boolean): boolean {
  const next = counts.findIndex((count) => count > 0);

  if (next === -1) {
    return wildcards >= meldsNeeded * 3 + (needPair ? 2 : 0);
  }

  if (needPair) {
    if (counts[next]! >= 2) {
      counts[next]! -= 2;
      const ok = search(counts, wildcards, meldsNeeded, false);
      counts[next]! += 2;
      if (ok) return true;
    }
    if (wildcards >= 1) {
      counts[next]! -= 1;
      const ok = search(counts, wildcards - 1, meldsNeeded, false);
      counts[next]! += 1;
      if (ok) return true;
    }
  }

  if (meldsNeeded > 0) {
    for (let realUsed = Math.min(3, counts[next]!); realUsed >= 1; realUsed--) {
      const wildcardsNeeded = 3 - realUsed;
      if (wildcards < wildcardsNeeded) continue;
      counts[next]! -= realUsed;
      const ok = search(counts, wildcards - wildcardsNeeded, meldsNeeded - 1, needPair);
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
      const ok = search(counts, wildcards - missing.length, meldsNeeded - 1, needPair);
      for (const m of present) counts[m]! += 1;
      if (ok) return true;
    }
  }

  return false;
}
