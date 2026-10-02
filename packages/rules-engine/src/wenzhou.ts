import { TileId, canStartChi, isSuited } from "./tiles.js";

/* Wenzhou rules: docs/rules.md. White Dragon (bai) is Caishen, a proxy for the joker's
 * own identity rather than a wildcard. A held joker can stand in for any tile; claims of a
 * discarded joker need a real tile in hand to anchor the meld's identity. */

export const WHITE_DRAGON: TileId = 33;

/* A discarded joker can complete any real-anchored meld; a discarded Caishen counts as bai or as
 * the joker's identity. */
export type WenzhouDiscardKind = "real" | "joker" | "caishen";

export function wenzhouDiscardKind(tile: TileId, jokerTile: TileId): WenzhouDiscardKind {
  if (tile === jokerTile) return "joker";
  if (tile === WHITE_DRAGON) return "caishen";
  return "real";
}

/* Split physical jokers out as wildcards and count White Dragons as the joker's identity. When the
 * joker is bai itself there is no separate proxy. */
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

/* Whether the concealed tiles complete `meldsNeeded` melds and a pair. Without
 * `allowWildcardPair` (Niu), the pair must be two real tiles. Declared melds are excluded. */
export function canCompleteWenzhouHand(
  counts: ArrayLike<number>,
  meldsNeeded: number,
  jokerTile: TileId,
  allowWildcardPair = true,
): boolean {
  const { working, wildcards } = foldCaishen(counts, jokerTile);
  return search(working, wildcards, meldsNeeded, true, allowWildcardPair);
}

/* For a complete hand: whether it needs a physical joker. White Dragon proxies do not count. */
export function usesPhysicalWildcard(counts: ArrayLike<number>, meldsNeeded: number, jokerTile: TileId): boolean {
  const { working } = foldCaishen(counts, jokerTile);
  return !search(Uint8Array.from(working), 0, meldsNeeded, true);
}

/* The physical tiles covering `count` copies of `tile`'s identity: real copies first, then
 * proxies. Null if the hand cannot cover them, or if `restrictToReal` and real copies fall short. */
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

/* The joker's own identity can only be filled by White Dragon; any other identity by jokers. */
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
  const fromJoker = Math.min(count, concealed[jokerTile]!);
  for (let i = 0; i < fromJoker; i++) tiles.push(jokerTile);
  return fromJoker === count ? tiles : null;
}

/* Fill every chi slot except the discard's. A slot of the joker's rank takes White Dragon, then a
 * physical joker at its own rank; any other slot takes a real copy, then a joker. Each physical
 * tile is spent once. A held joker at its own rank stays available when wildcard funding is
 * restricted, matching peng and gang claims of the joker's identity. */
function fillChi(
  concealed: ArrayLike<number>,
  start: TileId,
  discardSlot: number,
  discard: TileId,
  jokerTile: TileId,
  restrictToReal: boolean,
): TileId[] | null {
  let whites = restrictToReal || jokerTile === WHITE_DRAGON ? 0 : concealed[WHITE_DRAGON]!;
  let jokers = concealed[jokerTile]!;
  const meld = [start, start + 1, start + 2];
  meld[discardSlot] = discard;
  let jokerSlot: number | null = null;
  for (let slot = 0; slot < 3; slot++) {
    const rank = start + slot;
    if (slot === discardSlot) continue;
    if (rank === jokerTile) jokerSlot = slot;
    else if (concealed[rank]! > 0) meld[slot] = rank;
    else if (!restrictToReal && jokers > 0) {
      meld[slot] = jokerTile;
      jokers--;
    } else return null;
  }
  if (jokerSlot !== null) {
    if (whites > 0) {
      meld[jokerSlot] = WHITE_DRAGON;
      whites--;
    } else if (jokers > 0) {
      meld[jokerSlot] = jokerTile;
      jokers--;
    } else return null;
  }
  return meld;
}

/* Chis around a discarded real tile, one per window, with wildcards filling missing slots. */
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
    const meld = fillChi(concealed, start, tile - start, tile, jokerTile, restrictToReal);
    if (meld !== null) melds.push(meld);
  }
  return melds;
}

/* Identities a discarded joker can complete into a `count`-tile meld. Each needs a real copy in
 * hand to anchor it; otherwise wildcards could form a meld of any tile. */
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

/* Every peng and gang the hand can form on the discard, gangs first. A real discard anchors its
 * own identity and is placed first; a discarded wildcard is placed last. With `restrictToReal`
 * (noWildcardClaims) only the discard may be a wildcard. */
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
    for (const spent of [
      spendForIdentity(concealed, identity, 3, jokerTile, restrictToReal),
      spendForIdentity(concealed, identity, 2, jokerTile, restrictToReal),
    ]) {
      if (spent !== null) melds.push(discardFirst ? [tile, ...spent] : [...spent, tile]);
    }
  }
  return melds;
}

/* Chis using a discarded joker or Caishen in one slot, in any window with a real tile among the
 * other two. Caishen (`onlyJokerSlot`) can only take the joker's own rank. */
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
    for (let wildcardSlot = 0; wildcardSlot < 3; wildcardSlot++) {
      if (onlyJokerSlot && start + wildcardSlot !== jokerTile) continue;
      const anchored = [0, 1, 2].some((slot) => slot !== wildcardSlot && concealed[start + slot]! > 0);
      if (!anchored) continue;
      const meld = fillChi(concealed, start, wildcardSlot, discardedWildcard, jokerTile, restrictToReal);
      if (meld !== null) melds.push(meld);
    }
  }
  return melds;
}

/* Place the lowest remaining real tile in a pair, peng or chi, covering shortfalls with
 * wildcards. Every branch consumes that tile, so the search terminates. */
function search(
  counts: Uint8Array,
  wildcards: number,
  meldsNeeded: number,
  needPair: boolean,
  allowWildcardPair = true,
): boolean {
  const next = counts.findIndex((count) => count > 0);

  if (next === -1) {
    // Only wildcards remain to fill what is still needed.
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

    // `next` is the lowest real tile, so run slots below it can only be wildcards.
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

/* Eight Pairs: seven pairs and one triplet account for all 17 concealed tiles. */
export function canCompleteWenzhouEightPairs(counts: ArrayLike<number>, jokerTile: TileId): boolean {
  const { working, wildcards } = foldCaishen(counts, jokerTile);
  return searchEightPairs(working, wildcards, 8, false);
}

/* For a complete Eight Pairs hand: whether it needs a physical joker. */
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

/* All Triplets (碰碰胡): five pengs or gangs and a pair with no chi and no physical joker in any
 * meld or the concealed tiles, which include the winning tile. */
export function isWenzhouAllTriplets(
  concealedMelds: number,
  melds: readonly { kind: "chi" | "peng" | "gang"; tiles: readonly TileId[] }[],
  concealed: ArrayLike<number>,
  jokerTile: TileId,
): boolean {
  if (melds.some((m) => m.kind === "chi" || m.tiles.includes(jokerTile))) return false;
  const counts = Uint8Array.from(concealed);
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
