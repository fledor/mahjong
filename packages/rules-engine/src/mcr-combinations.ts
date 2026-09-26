import { MCR_PATTERN_BY_ID, type McrPatternId } from "./mcr-patterns.js";
import type { McrEntry } from "./mcr-types.js";

export interface McrCandidate extends McrEntry {
  relation?: "chi" | "peng";
}

const EXCLUSIONS: Partial<Record<McrPatternId, readonly McrPatternId[]>> = {
  "big-four-winds": ["big-three-winds", "all-pengs", "seat-wind", "prevalent-wind", "terminal-honor-peng"],
  "big-three-dragons": ["two-dragon-pengs", "dragon-peng"],
  "all-green": ["one-voided-suit"],
  "nine-gates": ["full-flush", "concealed-hand", "one-voided-suit", "no-honors", "terminal-honor-peng"],
  "four-gangs": ["three-gangs", "two-melded-gangs", "melded-gang", "all-pengs", "single-wait"],
  "seven-shifted-pairs": ["seven-pairs", "full-flush", "concealed-hand", "single-wait", "one-voided-suit", "no-honors"],
  "thirteen-orphans": ["all-types", "concealed-hand", "single-wait", "all-terminals-and-honors", "outside-hand"],
  "all-terminals": ["all-terminals-and-honors", "all-pengs", "outside-hand", "terminal-honor-peng", "no-honors"],
  "little-four-winds": ["big-three-winds", "terminal-honor-peng"],
  "little-three-dragons": ["two-dragon-pengs", "dragon-peng"],
  "all-honors": ["all-terminals-and-honors", "all-pengs", "outside-hand", "terminal-honor-peng", "one-voided-suit"],
  "four-concealed-pengs": ["three-concealed-pengs", "two-concealed-pengs", "all-pengs", "concealed-hand"],
  "pure-terminal-chis": ["seven-pairs", "full-flush", "all-chis", "pure-double-chi", "two-terminal-chis", "one-voided-suit", "no-honors"],
  "quadruple-chi": ["pure-triple-chi", "pure-double-chi", "tile-hog"],
  "four-pure-shifted-pengs": ["pure-shifted-pengs", "all-pengs"],
  "four-pure-shifted-chis": ["pure-shifted-chis", "short-straight", "two-terminal-chis"],
  "three-gangs": ["two-melded-gangs", "melded-gang"],
  "all-terminals-and-honors": ["all-pengs", "outside-hand", "terminal-honor-peng"],
  "seven-pairs": ["concealed-hand", "single-wait"],
  "greater-honors-and-knitted-tiles": ["lesser-honors-and-knitted-tiles", "all-types", "concealed-hand"],
  "lesser-honors-and-knitted-tiles": ["all-types", "concealed-hand"],
  "all-even-pengs": ["all-pengs", "all-simples", "no-honors"],
  "full-flush": ["half-flush", "one-voided-suit", "no-honors"],
  "pure-triple-chi": ["pure-double-chi"],
  "upper-tiles": ["upper-four", "no-honors"],
  "middle-tiles": ["all-simples", "no-honors"],
  "lower-tiles": ["lower-four", "no-honors"],
  "pure-straight": ["short-straight", "two-terminal-chis"],
  "three-suited-terminal-chis": ["all-chis", "no-honors", "mixed-double-chi", "two-terminal-chis"],
  "all-five": ["all-simples", "no-honors"],
  "triple-peng": ["double-peng"],
  "three-concealed-pengs": ["two-concealed-pengs"],
  "upper-four": ["no-honors"],
  "lower-four": ["no-honors"],
  "reversible-tiles": ["one-voided-suit"],
  "mixed-triple-chi": ["mixed-double-chi"],
  "last-tile-draw": ["self-drawn"],
  "replacement-win": ["self-drawn"],
  "robbing-gang": ["last-tile"],
  "two-concealed-gangs": ["concealed-gang", "two-concealed-pengs"],
  "half-flush": ["one-voided-suit"],
  "melded-hand": ["single-wait"],
  "two-dragon-pengs": ["dragon-peng"],
  "fully-concealed-hand": ["concealed-hand", "self-drawn"],
  "two-melded-gangs": ["melded-gang"],
  "all-chis": ["no-honors"],
  "all-simples": ["no-honors"],
};

const maskOf = (entry: McrEntry) => entry.groups.reduce((mask, index) => mask | (1 << index), 0);
const bitCount = (n: number) => { let count = 0; for (; n; n &= n - 1) count++; return count; };

function chooseRelations(candidates: McrCandidate[]): McrCandidate[] {
  let best: McrCandidate[] = [];
  let bestPoints = 0;
  const visited = new Set<string>();
  const search = (selected: number[], used: number, points: number) => {
    const key = [...selected].sort((a, b) => a - b).join(",");
    if (visited.has(key)) return;
    visited.add(key);
    if (points > bestPoints) { bestPoints = points; best = selected.map(index => candidates[index]!); }
    for (let index = 0; index < candidates.length; index++) {
      if (selected.includes(index)) continue;
      const candidate = candidates[index]!;
      const mask = maskOf(candidate);
      if (bitCount(mask & used) > 1 || (mask & ~used) === 0) continue;
      if (selected.some(i => candidates[i]!.id === candidate.id && (maskOf(candidates[i]!) & mask) !== 0)) continue;
      search([...selected, index], used | mask, points + candidate.points);
    }
  };
  search([], 0, 0);
  return best;
}

export function selectMcrCombination(candidates: McrCandidate[]): McrEntry[] {
  // Relational awards consume groups; hand traits and event awards do not.
  const selected = [
    ...candidates.filter(entry => !entry.relation),
    ...chooseRelations(candidates.filter(entry => entry.relation === "chi")),
    ...chooseRelations(candidates.filter(entry => entry.relation === "peng")),
  ];
  return selected.filter(entry => !selected.some(other => {
    if (other === entry) return false;
    if (entry.id === "terminal-honor-peng") {
      if (["seat-wind", "prevalent-wind", "big-three-winds"].includes(other.id) && entry.groups.every(group => other.groups.includes(group))) return true;
    }
    if (!EXCLUSIONS[other.id]?.includes(entry.id)) return false;
    if (other.id === "two-concealed-gangs" && entry.id === "concealed-gang") return entry.groups.every(group => other.groups.includes(group));
    // A three-group combination must not suppress an independent fourth group's award.
    if (other.relation && entry.relation) return entry.groups.every(group => other.groups.includes(group));
    return true;
  })).sort((a, b) => MCR_PATTERN_BY_ID[a.id].number - MCR_PATTERN_BY_ID[b.id].number || maskOf(a) - maskOf(b));
}
