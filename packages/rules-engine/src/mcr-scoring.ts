import { physicalHandCounts } from "./hand-structure.js";
import { decomposeMcrHand, KNITTED_SEQUENCES, mcrStructuralWaits } from "./mcr-decomposition.js";
import { selectMcrCombination, type McrCandidate } from "./mcr-combinations.js";
import { MCR_PATTERN_BY_ID, MCR_RULES_VERSION, type McrPatternId } from "./mcr-patterns.js";
import type { McrDecomposition, McrEntry, McrHand, McrScore } from "./mcr-types.js";
import { isTerminalOrHonor, parseTile, type TileId } from "./tiles.js";

const suit = (tile: TileId) => tile < 27 ? Math.floor(tile / 9) : -1;
const rank = (tile: TileId) => tile < 27 ? tile % 9 + 1 : 0;
const same = (values: number[]) => values.every(value => value === values[0]);
const consecutive = (values: number[], step: number) => values.every((value, index) => !index || value === values[index - 1]! + step);
const GREEN = new Set(["2t", "3t", "4t", "6t", "8t", "fa"].map(parseTile));
const REVERSIBLE = new Set(["1o", "2o", "3o", "4o", "5o", "8o", "9o", "2t", "4t", "5t", "6t", "8t", "9t", "bai"].map(parseTile));

function subsets(values: number[], size: number): number[][] {
  if (!size) return [[]];
  return values.flatMap((value, i) => subsets(values.slice(i + 1), size - 1).map(rest => [value, ...rest]));
}

function detect(hand: McrHand, decomposition: McrDecomposition, winningGroup: number, uniqueWait: boolean): McrCandidate[] {
  const { context } = hand;
  const { groups, kind } = decomposition;
  const all = groups.map((_, i) => i);
  const physical = physicalHandCounts(hand)!;
  const tiles = Array.from(physical).flatMap((n, tile) => Array<TileId>(n).fill(tile));
  const candidates: McrCandidate[] = [];
  type Override = Partial<Pick<McrCandidate, "relation" | "points" | "name" | "tiles">>;
  const add = (id: McrPatternId, indices = all, override: Override = {}) => {
    const pattern = MCR_PATTERN_BY_ID[id];
    candidates.push({ id, name: pattern.name, points: pattern.points, groups: indices, tiles: indices.flatMap(i => groups[i]!.tiles), ...override });
  };
  const related = (id: McrPatternId, indices: number[], relation: "chi" | "peng") => add(id, indices, { relation });
  const event = (id: McrPatternId) => add(id, [], { tiles: [context.winningTile] });
  const chis = all.filter(i => groups[i]!.type === "chi");
  const pengs = all.filter(i => groups[i]!.type === "peng" || groups[i]!.type === "gang");
  const gangs = pengs.filter(i => groups[i]!.type === "gang");
  const concealedGangs = gangs.filter(i => !groups[i]!.exposed);
  const exposedGangs = gangs.filter(i => groups[i]!.exposed);
  const concealedPengs = pengs.filter(i => !groups[i]!.exposed && (context.selfDrawn || i !== winningGroup));
  const dragons = pengs.filter(i => groups[i]!.tile >= 31);
  const winds = pengs.filter(i => groups[i]!.tile >= 27 && groups[i]!.tile <= 30);
  const pair = groups.find(group => group.type === "pair");
  const closed = hand.melds.every(meld => !meld.exposed);
  const usedSuits = new Set(tiles.filter(tile => tile < 27).map(suit));
  const honors = tiles.some(tile => tile >= 27);
  const specialClosed = ["seven-pairs", "thirteen-orphans", "honors-knitted"].includes(kind);

  if (tiles.every(tile => GREEN.has(tile))) add("all-green");
  if (tiles.every(tile => tile < 27 && (rank(tile) === 1 || rank(tile) === 9))) add("all-terminals");
  if (tiles.every(tile => tile >= 27)) add("all-honors");
  if (tiles.every(isTerminalOrHonor) && honors && usedSuits.size > 0) add("all-terminals-and-honors");
  if (usedSuits.size === 1) add(honors ? "half-flush" : "full-flush");
  if (usedSuits.size === 2) add("one-voided-suit");
  if (!honors) add("no-honors");
  if (tiles.every(tile => REVERSIBLE.has(tile))) add("reversible-tiles");
  if (usedSuits.size === 3 && tiles.some(tile => tile >= 27 && tile <= 30) && tiles.some(tile => tile >= 31)) add("all-types");
  if (tiles.every(tile => rank(tile) >= 7)) add("upper-tiles");
  if (tiles.every(tile => rank(tile) >= 4 && rank(tile) <= 6)) add("middle-tiles");
  if (tiles.every(tile => rank(tile) >= 1 && rank(tile) <= 3)) add("lower-tiles");
  if (tiles.every(tile => rank(tile) >= 6)) add("upper-four");
  if (tiles.every(tile => rank(tile) >= 1 && rank(tile) <= 4)) add("lower-four");
  if (tiles.every(tile => rank(tile) >= 2 && rank(tile) <= 8)) add("all-simples");

  if (kind === "seven-pairs") {
    add("seven-pairs");
    const pairs = groups.map(group => group.tile).sort((a, b) => a - b);
    if (same(pairs.map(suit)) && pairs[0]! < 27 && consecutive(pairs, 1)) add("seven-shifted-pairs");
  }
  if (kind === "thirteen-orphans") add("thirteen-orphans");
  if (kind === "honors-knitted") {
    add(tiles.filter(tile => tile >= 27).length === 7 ? "greater-honors-and-knitted-tiles" : "lesser-honors-and-knitted-tiles");
    if (KNITTED_SEQUENCES.some(seq => seq.every(tile => physical[tile]! > 0))) add("knitted-straight");
  }
  if (kind === "knitted-straight") add("knitted-straight", all.filter(i => groups[i]!.type === "knitted"));

  if (kind === "standard") {
    if (pengs.length === 4) add("all-pengs");
    if (pengs.length === 4 && tiles.every(tile => tile < 27 && rank(tile) % 2 === 0)) add("all-even-pengs");
    if (groups.every(group => group.tiles.some(isTerminalOrHonor))) add("outside-hand");
    if (groups.every(group => group.tiles.some(tile => rank(tile) === 5))) add("all-five");
    if (chis.length === 4 && pair!.tile < 27) add("all-chis");
    if (!context.selfDrawn && hand.melds.length === 4 && hand.melds.every(meld => meld.exposed)) add("melded-hand");
    if (chis.length === 4 && rank(pair!.tile) === 5) {
      const starts = chis.map(i => groups[i]!.tile).sort((a, b) => a - b);
      if (starts.every(tile => suit(tile) === suit(pair!.tile)) && starts.map(rank).join(",") === "1,1,7,7") add("pure-terminal-chis");
      const chiSuits = [...new Set(starts.map(suit))];
      if (chiSuits.length === 2 && !chiSuits.includes(suit(pair!.tile)) && chiSuits.every(s => starts.filter(tile => suit(tile) === s).map(rank).join(",") === "1,7")) add("three-suited-terminal-chis");
    }
  } else if (kind === "knitted-straight" && chis.length === 1 && pair!.tile < 27) add("all-chis");

  if (closed) {
    if (context.selfDrawn) add("fully-concealed-hand");
    else if (!specialClosed) add("concealed-hand");
  }
  if (context.selfDrawn) event("self-drawn");
  if (context.lastTile) event("last-tile");
  if (context.lastDraw) event(context.selfDrawn ? "last-tile-draw" : "last-tile-claim");
  if (context.replacementWin && context.selfDrawn) event("replacement-win");
  if (context.robbingGang && !context.selfDrawn) event("robbing-gang");

  if (winds.length === 4) add("big-four-winds", winds);
  if (winds.length === 3) {
    add("big-three-winds", winds);
    if (pair && pair.tile >= 27 && pair.tile <= 30) add("little-four-winds", [...winds, groups.indexOf(pair)]);
  }
  if (dragons.length === 3) add("big-three-dragons", dragons);
  if (dragons.length === 2) {
    add("two-dragon-pengs", dragons);
    if (pair && pair.tile >= 31) add("little-three-dragons", [...dragons, groups.indexOf(pair)]);
  }
  for (const i of pengs) {
    const tile = groups[i]!.tile;
    if (tile >= 31) add("dragon-peng", [i]);
    else if (isTerminalOrHonor(tile)) add("terminal-honor-peng", [i]);
    if (tile === parseTile(context.seatWind)) add("seat-wind", [i]);
    if (tile === parseTile(context.prevalentWind)) add("prevalent-wind", [i]);
  }
  if (concealedPengs.length >= 2) add(concealedPengs.length === 4 ? "four-concealed-pengs" : concealedPengs.length === 3 ? "three-concealed-pengs" : "two-concealed-pengs", concealedPengs);
  if (gangs.length === 4) add("four-gangs", gangs);
  else if (gangs.length === 3) add("three-gangs", gangs);
  if (gangs.length === 2 && concealedGangs.length === 1) {
    // Pattern 57's note values one concealed and one melded gang at six points as a variant of it.
    add("two-melded-gangs", gangs, { points: 6, name: "Concealed and Melded Gang" });
  } else {
    for (let i = 0; i < concealedGangs.length; i += 2) {
      const indices = concealedGangs.slice(i, i + 2);
      add(indices.length === 2 ? "two-concealed-gangs" : "concealed-gang", indices);
    }
    if (exposedGangs.length === 2 && gangs.length === 2) add("two-melded-gangs", exposedGangs);
    else if (exposedGangs.length === 1 && gangs.length === 1) add("melded-gang", exposedGangs);
  }
  for (let tile = 0; tile < physical.length; tile++) {
    if (physical[tile] === 4 && !gangs.some(i => groups[i]!.tile === tile)) {
      add("tile-hog", all.filter(i => groups[i]!.tiles.includes(tile)), { tiles: Array<TileId>(4).fill(tile) });
    }
  }

  for (const indices of subsets(chis, 4)) {
    const starts = indices.map(i => groups[i]!.tile).sort((a, b) => a - b);
    if (same(starts)) related("quadruple-chi", indices, "chi");
    if (same(starts.map(suit)) && (consecutive(starts, 1) || consecutive(starts, 2))) related("four-pure-shifted-chis", indices, "chi");
  }
  for (const indices of subsets(chis, 3)) {
    const starts = indices.map(i => groups[i]!.tile).sort((a, b) => a - b);
    const ranks = starts.map(rank).sort((a, b) => a - b);
    if (same(starts.map(suit))) {
      if (same(starts)) related("pure-triple-chi", indices, "chi");
      if (consecutive(starts, 1) || consecutive(starts, 2)) related("pure-shifted-chis", indices, "chi");
      if (ranks.join(",") === "1,4,7") related("pure-straight", indices, "chi");
    } else if (new Set(starts.map(suit)).size === 3) {
      if (same(ranks)) related("mixed-triple-chi", indices, "chi");
      if (consecutive(ranks, 1)) related("mixed-shifted-chis", indices, "chi");
      if (ranks.join(",") === "1,4,7") related("mixed-straight", indices, "chi");
    }
  }
  for (const indices of subsets(chis, 2)) {
    const [a, b] = indices.map(i => groups[i]!.tile) as [number, number];
    if (a === b) related("pure-double-chi", indices, "chi");
    else if (suit(a) !== suit(b) && rank(a) === rank(b)) related("mixed-double-chi", indices, "chi");
    else if (suit(a) === suit(b)) {
      if (Math.abs(a - b) === 3) related("short-straight", indices, "chi");
      if (Math.min(rank(a), rank(b)) === 1 && Math.max(rank(a), rank(b)) === 7) related("two-terminal-chis", indices, "chi");
    }
  }
  const suitedPengs = pengs.filter(i => groups[i]!.tile < 27);
  for (const indices of subsets(suitedPengs, 4)) {
    const starts = indices.map(i => groups[i]!.tile).sort((a, b) => a - b);
    if (same(starts.map(suit)) && consecutive(starts, 1)) related("four-pure-shifted-pengs", indices, "peng");
  }
  for (const indices of subsets(suitedPengs, 3)) {
    const starts = indices.map(i => groups[i]!.tile).sort((a, b) => a - b);
    const ranks = starts.map(rank).sort((a, b) => a - b);
    if (same(starts.map(suit)) && consecutive(starts, 1)) related("pure-shifted-pengs", indices, "peng");
    if (new Set(starts.map(suit)).size === 3) {
      if (same(ranks)) related("triple-peng", indices, "peng");
      if (consecutive(ranks, 1)) related("mixed-shifted-pengs", indices, "peng");
    }
  }
  for (const indices of subsets(suitedPengs, 2)) {
    if (same(indices.map(i => rank(groups[i]!.tile)))) related("double-peng", indices, "peng");
  }

  if (hand.melds.length === 0 && usedSuits.size === 1 && !honors) {
    const before = Uint8Array.from(hand.concealed);
    before[context.winningTile]!--;
    const start = suit(context.winningTile) * 9;
    if ([3, 1, 1, 1, 1, 1, 1, 1, 3].every((n, i) => before[start + i] === n)) add("nine-gates");
  }
  if (uniqueWait && !specialClosed) {
    const group = groups[winningGroup]!;
    if (group.type === "pair") add("single-wait", [winningGroup]);
    else if (group.type === "chi") {
      if (context.winningTile === group.tile + 1) add("closed-wait", [winningGroup]);
      else if ((rank(group.tile) === 1 && context.winningTile === group.tile + 2) || (rank(group.tile) === 7 && context.winningTile === group.tile)) add("edge-wait", [winningGroup]);
    }
  }
  return candidates;
}

export function scoreMcrHand(hand: McrHand): McrScore | null {
  const { winningTile } = hand.context;
  if (!Number.isInteger(winningTile) || winningTile < 0 || winningTile >= 34 || hand.concealed[winningTile]! < 1) return null;
  const decompositions = decomposeMcrHand(hand);
  if (!decompositions.length) return null;
  const before = Uint8Array.from(hand.concealed);
  before[winningTile]!--;
  const uniqueWait = mcrStructuralWaits({ concealed: before, melds: hand.melds }).length === 1;
  let best: McrScore | null = null;
  for (const decomposition of decompositions) {
    for (let winningGroup = 0; winningGroup < decomposition.groups.length; winningGroup++) {
      const group = decomposition.groups[winningGroup]!;
      if (group.fixedIndex !== null || !group.tiles.includes(winningTile)) continue;
      let entries = selectMcrCombination(detect(hand, decomposition, winningGroup, uniqueWait));
      if (!entries.length) entries = [{ id: "chicken-hand", name: "Chicken Hand", points: 8, groups: [], tiles: [] }];
      const qualifyingPoints = entries.reduce((sum, entry) => sum + entry.points, 0);
      const flowers = [...new Set(hand.context.flowers ?? [])].filter(tile => Number.isInteger(tile) && tile >= 34 && tile <= 41);
      if (flowers.length) entries = [...entries, { id: "flower-tiles", name: "Flower Tiles", points: flowers.length, groups: [], tiles: flowers } satisfies McrEntry];
      const score: McrScore = { ruleset: "mcr", rulesVersion: MCR_RULES_VERSION, qualifyingPoints, flowerPoints: flowers.length, totalPoints: qualifyingPoints + flowers.length, canWin: qualifyingPoints >= 8, entries, decomposition, winningGroup };
      if (!best || score.totalPoints > best.totalPoints) best = score;
    }
  }
  return best;
}
