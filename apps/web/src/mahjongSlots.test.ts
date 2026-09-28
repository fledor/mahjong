import { scoreMcrHand } from "@mahjong/rules-engine";
import { describe, expect, it } from "vitest";
import { spinMahjongHand, titleClickWindow } from "./slotMachine";

describe("Mahjong slots", () => {
  it("requires eight title clicks within the rolling eight-second window", () => {
    let clicks: number[] = [];
    for (let i = 0; i < 7; i++) clicks = titleClickWindow(clicks, i * 1000);
    expect(clicks).toHaveLength(7);
    expect(titleClickWindow(clicks, 8000)).toHaveLength(8);
    expect(titleClickWindow(clicks, 8001)).toHaveLength(7);
    expect(titleClickWindow(clicks, 15000)).toHaveLength(1);
  });
  it("produces physical complete hands and pays only MCR-qualified scores", () => {
    let seed = 918273;
    const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const seats = new Set<string>();
    const rounds = new Set<string>();
    const selfDrawn = new Set<boolean>();
    const exposureCounts = new Set<number>();
    let wins = 0;
    let misses = 0;
    for (let i = 0; i < 200; i++) {
      const result = spinMahjongHand(random);
      seats.add(result.context.seatWind);
      rounds.add(result.context.prevalentWind);
      selfDrawn.add(result.context.selfDrawn);
      exposureCounts.add(result.melds.length);
      expect(scoreMcrHand({ concealed: result.concealed, melds: result.melds, context: result.context })).toEqual(result.score);
      expect(result.exposed.filter(Boolean)).toHaveLength(result.melds.length * 3);
      expect(result.concealed.reduce((sum, count) => sum + count, 0) + result.melds.length * 3).toBe(14);
      expect(result.tiles).toHaveLength(14);
      for (const tile of new Set(result.tiles)) expect(result.tiles.filter(value => value === tile).length).toBeLessThanOrEqual(4);
      expect(result.score.ruleset).toBe("mcr");
      expect(result.points).toBe(result.score.canWin ? result.score.totalPoints : 0);
      if (result.points) wins++; else misses++;
    }
    expect(seats.size).toBe(4);
    expect(rounds.size).toBe(4);
    expect(selfDrawn).toEqual(new Set([true, false]));
    expect(exposureCounts).toEqual(new Set([0, 1, 2, 3, 4]));
    expect(wins).toBeGreaterThan(0);
    expect(misses).toBeGreaterThan(0);
  });
});
