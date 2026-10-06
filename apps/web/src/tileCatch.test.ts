import { describe, expect, it } from "vitest";
import {
  EMPTY_CATCH, IDLE_CLEAR_MS, dropSelected, evaluateCatchHand, gapScale, pickCatchTile, selectTile, tickCatch,
  type CatchState,
} from "./tileCatch";

/* Each tile sits in its own slot, as when separate background tiles are on screen together. */
const pickAll = (tiles: number[], start: CatchState = EMPTY_CATCH, firstSlot = 0): { state: CatchState; consumed: number[][] } => {
  let state = start;
  const consumed: number[][] = [];
  tiles.forEach((tile, i) => {
    const result = selectTile(state, { slot: firstSlot + i, cycle: 1, tile }, 1000 + i);
    state = result.state;
    consumed.push(result.consumed);
  });
  return { state, consumed };
};

describe("tile catch", () => {
  it("keeps clicked tiles selected until the meld is complete, then consumes all three", () => {
    const { state, consumed } = pickAll([2, 4, 3]);
    expect(consumed.slice(0, 2)).toEqual([[], []]);
    expect([...consumed[2]!].sort()).toEqual([0, 1, 2]);
    expect(state.melds).toEqual([{ kind: "chi", tiles: [2, 3, 4] }]);
    expect(state.selected).toHaveLength(0);
    const partial = pickAll([5, 5]);
    expect(partial.state.melds).toHaveLength(0);
    expect(partial.state.selected).toHaveLength(2);
  });
  it("locks three identical tiles into a peng", () => {
    expect(pickAll([5, 5, 5]).state.melds).toEqual([{ kind: "peng", tiles: [5, 5, 5] }]);
  });
  it("does not build a chi across suits or from honors", () => {
    expect(pickAll([7, 8, 9]).state.melds).toHaveLength(0);
    expect(pickAll([27, 28, 29]).state.melds).toHaveLength(0);
  });
  it("keeps only the last four clicks selected", () => {
    const { state } = pickAll([0, 9, 18, 27, 28]);
    expect(state.selected.map(entry => entry.slot)).toEqual([1, 2, 3, 4]);
    expect(state.biased.map(entry => entry.slot)).toEqual([1, 2, 3, 4]);
    const meld = pickAll([5, 5, 0, 9, 18, 5]).state;
    expect(meld.melds).toHaveLength(0);
  });
  it("toggles a selected tile off when clicked again", () => {
    const first = selectTile(EMPTY_CATCH, { slot: 0, cycle: 1, tile: 3 }, 0);
    const second = selectTile(first.state, { slot: 0, cycle: 1, tile: 3 }, 1);
    expect(second.state.selected).toHaveLength(0);
  });
  it("forgets a selected tile once it despawns", () => {
    const { state } = pickAll([5, 5]);
    const dropped = dropSelected(state, 0, 1);
    expect(dropped.selected.map(entry => entry.slot)).toEqual([1]);
    expect(pickAll([5], dropped, 2).state.melds).toHaveLength(0);
    expect(dropSelected(dropped, 9, 9)).toBe(dropped);
  });
  it("upgrades a locked peng to a gang with one click on a fourth copy", () => {
    const { state } = pickAll([5, 5, 5]);
    const result = selectTile(state, { slot: 3, cycle: 1, tile: 5 }, 2000);
    expect(result.state.melds).toEqual([{ kind: "gang", tiles: [5, 5, 5, 5] }]);
    expect(result.consumed).toEqual([3]);
  });
  it("collects each flower once and ignores a fifth copy of a tile", () => {
    const flower = selectTile(EMPTY_CATCH, { slot: 0, cycle: 1, tile: 36 }, 0);
    expect(flower.state.flowers).toEqual([36]);
    expect(flower.consumed).toEqual([0]);
    expect(selectTile(flower.state, { slot: 1, cycle: 1, tile: 36 }, 1).consumed).toEqual([]);
    const gang = pickAll([5, 5, 5, 5]).state;
    const fifth = selectTile(gang, { slot: 4, cycle: 1, tile: 5 }, 2000);
    expect(fifth.state).toBe(gang);
  });
  it("clears everything after the idle period unless a hand was won", () => {
    const { state } = pickAll([5, 5, 5]);
    expect(tickCatch(state, 1000 + IDLE_CLEAR_MS - 5000)).toBe(state);
    expect(tickCatch(state, 1000 + IDLE_CLEAR_MS + 1000).melds).toHaveLength(0);
  });
  it("wins with four melds and a pair, scoring both rulesets", () => {
    const { state } = pickAll([0, 1, 2, 9, 10, 11, 18, 19, 20, 4, 4, 4, 13, 13]);
    expect(state.win?.pair).toBe(13);
    expect(state.win!.melds).toHaveLength(4);
    expect(state.win!.mcr).not.toBeNull();
    expect(state.win!.hongKong).not.toBeNull();
  });
  it("cannot win with the pair selected while the last meld is built, since that needs five selected tiles", () => {
    const { state } = pickAll([0, 1, 2, 9, 10, 11, 18, 19, 20, 13, 13, 4, 4, 4]);
    expect(state.win).toBeNull();
    expect(state.melds).toHaveLength(4);
    expect(pickAll([13], state, 14).state.win?.pair).toBe(13);
  });
  it("scores caught flowers as bonus tiles", () => {
    const melds = [
      { kind: "chi" as const, tiles: [0, 1, 2] },
      { kind: "chi" as const, tiles: [9, 10, 11] },
      { kind: "chi" as const, tiles: [18, 19, 20] },
      { kind: "peng" as const, tiles: [4, 4, 4] },
    ];
    const plain = evaluateCatchHand(melds, 13, []);
    const withFlowers = evaluateCatchHand(melds, 13, [34, 35]);
    expect(withFlowers.mcr!.points).toBe(plain.mcr!.points + 2);
    expect(withFlowers.hongKong!.fan).toBeGreaterThan(plain.hongKong!.fan as number);
  });
  it("scores collected melds as exposed, not concealed", () => {
    const { state } = pickAll([0, 1, 2, 9, 10, 11, 18, 19, 20, 4, 4, 4, 13, 13]);
    const names = [...state.win!.mcr!.entries.map(entry => entry.name), ...state.win!.hongKong!.names];
    expect(names.filter(name => /concealed/i.test(name))).toEqual([]);
  });
  it("scores a gang hand", () => {
    const win = evaluateCatchHand(
      [
        { kind: "gang", tiles: [4, 4, 4, 4] },
        { kind: "chi", tiles: [0, 1, 2] },
        { kind: "chi", tiles: [9, 10, 11] },
        { kind: "peng", tiles: [18, 18, 18] },
      ],
      13,
      [],
    );
    expect(win.mcr).not.toBeNull();
    expect(win.hongKong).not.toBeNull();
  });
  it("spawns faster once boosted", () => {
    expect(gapScale(true)).toBeLessThan(gapScale(false));
  });
  it("stops biasing spawns once a meld is collected, even with other tiles still selected", () => {
    const { state } = pickAll([3, 4, 6]);
    expect(state.biased).toHaveLength(3);
    const done = selectTile(state, { slot: 3, cycle: 1, tile: 5 }, 2000).state;
    expect(done.melds).toHaveLength(1);
    expect(done.biased).toHaveLength(0);
    expect(done.selected.map(entry => entry.tile)).toEqual([6]);
    expect(pickCatchTile(done, [], () => 0.5)).toBe(21);
  });
  it("never spawns more copies of a tile than remain after the box and the screen", () => {
    const { state } = pickAll([5, 5, 5]);
    const everyPick = new Set<number>();
    let seed = 11;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < 2000; i++) everyPick.add(pickCatchTile(state, [5, 36], random));
    expect(everyPick.has(5)).toBe(false);
    expect(everyPick.has(36)).toBe(false);
    expect(everyPick.has(6)).toBe(true);
    const gang = pickAll([5, 5, 5, 5]).state;
    expect(pickCatchTile(gang, [], () => 0.0)).not.toBe(5);
  });
  it("counts the winning pair against the remaining copies", () => {
    const { state } = pickAll([0, 1, 2, 9, 10, 11, 18, 19, 20, 4, 4, 4, 13, 13]);
    const picks = new Set<number>();
    for (let i = 0; i < 42; i++) picks.add(pickCatchTile(state, [13, 13], () => i / 42));
    expect(picks.has(13)).toBe(false);
    expect(picks.has(4)).toBe(true);
    expect(pickCatchTile(state, [4], () => 4 / 42)).not.toBe(4);
  });
  it("does not make a selected honor more likely to repeat than a suited tile", () => {
    const rate = (tile: number) => {
      const held = selectTile(EMPTY_CATCH, { slot: 0, cycle: 1, tile }, 0).state;
      let seed = 3;
      const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
      let same = 0;
      for (let i = 0; i < 2000; i++) if (pickCatchTile(held, [], random) === tile) same++;
      return same / 2000;
    };
    expect(rate(27)).toBeLessThanOrEqual(rate(3) + 0.01);
    expect(rate(27)).toBeGreaterThan(0.05);
  });
  it("picks uniform tiles with nothing selected and biases toward selected tiles otherwise", () => {
    expect(pickCatchTile(EMPTY_CATCH, [], () => 0.5)).toBe(21);
    const held = selectTile(EMPTY_CATCH, { slot: 0, cycle: 1, tile: 3 }, 0).state;
    let seed = 7;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    let near = 0;
    for (let i = 0; i < 1000; i++) if (Math.abs(pickCatchTile(held, [], random) - 3) <= 2) near++;
    expect(near).toBeGreaterThan(450);
  });
  it("wins with Eight Immortals on the eighth flower", () => {
    const flowers = [34, 35, 36, 37, 38, 39, 40, 41];
    const seven = pickAll(flowers.slice(0, 7)).state;
    expect(seven.win).toBeNull();
    const { state } = pickAll(flowers.slice(7), seven, 7);
    expect(state.win).toMatchObject({ pair: null, melds: [], flowers, mcr: null, hongKong: { fan: 8, names: ["Eight Immortals"] } });
  });
});
