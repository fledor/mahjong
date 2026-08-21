import { describe, expect, it } from "vitest";
import { ScoringContext, scoreHongKongHand } from "./hongkong-scoring.js";
import { parseHand } from "./tiles.js";

const silent: ScoringContext = {
  seatWind: "nan",
  prevalentWind: "bei",
  selfDrawn: false,
  fullyConcealed: false,
};

function names(entries: { name: string }[]): string[] {
  return entries.map((entry) => entry.name).sort();
}

describe("scoreHongKongHand", () => {
  it("returns null for a non-winning hand", () => {
    const hand = parseHand(
      "1w 2w 4w 5w 7w 8o 9o dong nan xi bei zhong fa bai",
    );
    expect(scoreHongKongHand(hand, silent)).toBeNull();
  });

  it("scores an all-chow hand at 1 fan", () => {
    const hand = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o dong dong");
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(1);
    expect(names(score!.entries)).toEqual(["All Chow"]);
  });

  it("stacks self-pick and fully-concealed bonuses onto the base hand", () => {
    const hand = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o dong dong");
    const score = scoreHongKongHand(hand, {
      ...silent,
      selfDrawn: true,
      fullyConcealed: true,
    });
    expect(score?.fan).toBe(3);
    expect(names(score!.entries)).toEqual(
      ["All Chow", "Fully Concealed Hand", "Self-Pick"].sort(),
    );
  });

  it("scores a hand that is both all-pungs and pure-suit", () => {
    const hand = parseHand("1w 1w 1w 4w 4w 4w 7w 7w 7w 2w 2w 2w 5w 5w");
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(10);
    expect(names(score!.entries)).toEqual(["All One Suit", "All Pungs"].sort());
  });

  it("scores mixed one suit (one suit + honors)", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong dong zhong zhong");
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(3);
    expect(names(score!.entries)).toEqual(["Mixed One Suit"]);
  });

  it("scores seven pairs as a special shape (not implemented by the oracle — flagged, see file header)", () => {
    const hand = parseHand("1w 1w 3w 3w 5w 5w 7t 7t 9t 9t dong dong zhong zhong");
    const score = scoreHongKongHand(hand, silent);
    expect(score).toEqual({ fan: 4, entries: [{ name: "Seven Pairs", fan: 4 }] });
  });

  it("scores thirteen orphans as a limit hand", () => {
    const hand = parseHand(
      "1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa bai 1w",
    );
    const score = scoreHongKongHand(hand, silent);
    expect(score).toEqual({
      fan: "limit",
      entries: [{ name: "Thirteen Orphans", fan: "limit" }],
    });
  });

  it("suppresses the individual dragon bonus for pungs already counted in Small Three Dragons", () => {
    const hand = parseHand(
      "zhong zhong zhong fa fa fa bai bai 1w 2w 3w 4t 5t 6t",
    );
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(5);
    expect(names(score!.entries)).toEqual(["Small Three Dragons"]);
  });

  it("still stacks All Pungs with Small Three Dragons (only the per-dragon bonus is suppressed)", () => {
    const hand = parseHand(
      "zhong zhong zhong fa fa fa bai bai 2w 2w 2w 8t 8t 8t",
    );
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(8);
    expect(names(score!.entries)).toEqual(["All Pungs", "Small Three Dragons"].sort());
  });

  it("treats Great Three Dragons as a limit hand, discarding other bonuses", () => {
    const hand = parseHand(
      "zhong zhong zhong fa fa fa bai bai bai 1w 2w 3w 9t 9t",
    );
    const score = scoreHongKongHand(hand, {
      ...silent,
      selfDrawn: true,
      fullyConcealed: true,
    });
    expect(score).toEqual({
      fan: "limit",
      entries: [{ name: "Great Three Dragons", fan: "limit" }],
    });
  });

  it("treats Small Four Winds as a limit hand", () => {
    const hand = parseHand(
      "dong dong dong nan nan nan xi xi xi 1w 1w 1w bei bei",
    );
    const score = scoreHongKongHand(hand, { ...silent, seatWind: "bei" });
    expect(score).toEqual({
      fan: "limit",
      entries: [{ name: "Small Four Winds", fan: "limit" }],
    });
  });

  it("treats Great Four Winds as a limit hand", () => {
    const hand = parseHand(
      "dong dong dong nan nan nan xi xi xi bei bei bei 5w 5w",
    );
    const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", prevalentWind: "dong" });
    expect(score).toEqual({
      fan: "limit",
      entries: [{ name: "Great Four Winds", fan: "limit" }],
    });
  });

  it("collapses seat+prevalent wind into a single Double Wind bonus", () => {
    const hand = parseHand("dong dong dong 1w 2w 3w 4t 5t 6t 7o 8o 9o 5o 5o");
    const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", prevalentWind: "dong" });
    expect(score?.fan).toBe(2);
    expect(names(score!.entries)).toEqual(["Double Wind"]);
  });

  describe("oracle parity (hk-mahjong-hand-calculation FaanCalculation.test.ts)", () => {
    const cases: [string, string, number][] = [
      ["雞糊 (no pattern)", "1o 1o 1o 4o 4o 4o 2w 3w 4w 1t 1t 1t 6o 6o", 0],
      ["平糊 (all chow)", "1o 2o 3o 1t 2t 3t 1w 2w 3w 4w 5w 6w 7w 7w", 1],
      [
        "混一色 (mixed one suit)",
        "1t 1t 1t 5t 5t 5t 7t 8t 9t xi xi xi bei bei",
        3,
      ],
      [
        "混一色 對對糊 (mixed one suit + all pungs)",
        "1t 1t 1t 5t 5t 5t 8t 8t 8t xi xi xi bei bei",
        6,
      ],
      [
        "對對糊 有中發白 (all pungs, one dragon)",
        "2o 2o 2o 2w 2w 2w 5o 5o 5o bai bai bai nan nan",
        4,
      ],
      [
        "對對糊 無中發白 (all pungs, no dragons)",
        "2o 2o 2o 2w 2w 2w 5o 5o 5o 5t 5t 5t nan nan",
        3,
      ],
      [
        "花么 (mixed orphans + all pungs)",
        "dong dong dong 9w 9w 9w 9t 9t 9t 1o 1o 1o bei bei",
        4,
      ],
      [
        "清一色 (pure one suit)",
        "1w 1w 1w 3w 3w 3w 5w 5w 5w 7w 8w 9w 9w 9w",
        7,
      ],
      [
        "清一色 平糊 (pure one suit + all chow)",
        "1o 2o 3o 2o 3o 4o 4o 5o 6o 7o 8o 9o 9o 9o",
        8,
      ],
    ];

    it.each(cases)("%s => %d fan", (_label, tokens, expectedFan) => {
      const score = scoreHongKongHand(parseHand(tokens), silent);
      expect(score?.fan).toBe(expectedFan);
    });
  });

  describe("kongs", () => {
    it("scores four kongs + pair as the All Kongs limit hand", () => {
      const hand = parseHand(
        "1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 4w dong dong",
      );
      const score = scoreHongKongHand(hand, { ...silent, kongCount: 4 });
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["All Kongs"]);
    });

    it("scores win-by-kong as 2 fan instead of a normal self-pick", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, {
        ...silent,
        selfDrawn: true,
        winByKong: true,
      });
      expect(names(score!.entries)).toContain("Win by Kong");
      expect(score!.entries.find((e) => e.name === "Win by Kong")!.fan).toBe(2);
      expect(names(score!.entries)).not.toContain("Self-Pick");
    });

    it("adds 1 fan for robbing a kong", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, { ...silent, robbingKong: true });
      expect(score!.entries.find((e) => e.name === "Robbing the Kong")!.fan).toBe(1);
    });

    it("scores win-by-double-kong as a limit hand", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, { ...silent, winByDoubleKong: true });
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["Win by Double Kong"]);
    });
  });

  describe("additional limit hands and bonuses", () => {
    it("scores All Honors (字一色) as a limit hand", () => {
      const hand = parseHand("dong dong dong nan nan nan xi xi xi zhong zhong zhong fa fa");
      const score = scoreHongKongHand(hand, silent);
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["All Honors"]);
    });

    it("scores Nine Gates (九子連環) as a limit hand", () => {
      const hand = parseHand("1w 1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w");
      const score = scoreHongKongHand(hand, silent);
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["Nine Gates"]);
    });

    it("scores All Terminals (全幺九) as a limit hand", () => {
      const hand = parseHand("1w 1w 1w 9w 9w 9w 1t 1t 1t 9o 9o 9o 1o 1o");
      const score = scoreHongKongHand(hand, silent);
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["All Terminals"]);
    });

    it("scores Kaan Kaan (坎坎糊) as a limit hand when concealed + self-picked", () => {
      const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 4w 5w 5w");
      const score = scoreHongKongHand(hand, {
        ...silent,
        selfDrawn: true,
        fullyConcealed: true,
      });
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["Kaan Kaan Hand"]);
    });

    it("scores mixed orphans (花幺) at 1 fan alongside all pungs", () => {
      const hand = parseHand("1w 1w 1w 9w 9w 9w dong dong dong 1t 1t 1t nan nan");
      const score = scoreHongKongHand(hand, silent);
      expect(names(score!.entries)).toContain("Mixed Orphans");
      expect(score!.entries.find((e) => e.name === "Mixed Orphans")!.fan).toBe(1);
    });

    it("adds 1 fan for winning by last catch", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, { ...silent, winByLastCatch: true });
      expect(score!.entries.find((e) => e.name === "Win by Last Catch")!.fan).toBe(1);
    });

    it("scores heavenly and earthly hands as limit hands", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      expect(scoreHongKongHand(hand, { ...silent, heavenlyHand: true })?.fan).toBe("limit");
      expect(scoreHongKongHand(hand, { ...silent, earthlyHand: true })?.fan).toBe("limit");
    });
  });

  describe("flowers", () => {
    const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");

    it("scores a matching flower (正花) at 1 fan", () => {
      // spring (34) matches dong/east.
      const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", flowers: [34] });
      expect(score!.entries.find((e) => e.name === "Flower")!.fan).toBe(1);
    });

    it("does not score a non-matching flower", () => {
      // winter (37) matches bei/north, not dong/east.
      const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", flowers: [37] });
      expect(names(score!.entries)).not.toContain("Flower");
    });

    it("scores a complete season set at 2 fan instead of individual flowers", () => {
      const score = scoreHongKongHand(hand, {
        ...silent,
        seatWind: "dong",
        flowers: [34, 35, 36, 37],
      });
      expect(score!.entries.find((e) => e.name === "Complete Seasons")!.fan).toBe(2);
      expect(names(score!.entries)).not.toContain("Flower");
    });
  });

  describe("oracle parity (HSKPeter/hk-mahjong-hand-calculation)", () => {
    const cases: [string, number | "limit", ScoringContext][] = [
      ["1o 1o 1o 4o 4o 4o 2w 3w 4w 1t 1t 1t 6o 6o", 0, silent], // 雞糊
      ["1o 2o 3o 1t 2t 3t 1w 2w 3w 4w 5w 6w 7w 7w", 1, silent], // 平糊
      ["1t 1t 1t 5t 5t 5t 7t 8t 9t xi xi xi bei bei", 3, silent], // 混一色
      ["1t 1t 1t 5t 5t 5t 8t 8t 8t xi xi xi bei bei", 6, silent], // 混一色 對對糊
      ["2o 2o 2o 2w 2w 2w 5o 5o 5o bai bai bai nan nan", 4, silent], // 對對糊 (有中發白)
      ["2o 2o 2o 2w 2w 2w 5o 5o 5o 5t 5t 5t nan nan", 3, silent], // 對對糊 (無中發白)
      ["dong dong dong 9w 9w 9w 9t 9t 9t 1o 1o 1o bei bei", 4, silent], // 花么
      ["zhong zhong zhong fa fa fa bai bai 7w 8w 9w 1o 1o 1o", 5, silent], // 小三元
      ["zhong zhong zhong fa fa fa bai bai 2w 2w 2w 8t 8t 8t", 8, silent], // 小三元 對對糊
      ["fa fa fa bai bai bai 3w 3w 3w 4w 4w 4w zhong zhong", 11, { ...silent, kongCount: 1 }],
      ["1w 1w 1w 3w 3w 3w 5w 5w 5w 7w 8w 9w 9w 9w", 7, silent], // 清一色
      ["1w 1w 1w 3w 3w 3w 5w 5w 5w 7w 7w 9w 9w 9w", 10, silent], // 清一色 對對糊
      ["1o 2o 3o 2o 3o 4o 4o 5o 6o 7o 8o 9o 9o 9o", 8, silent], // 清一色 平糊
      ["dong dong dong nan nan nan xi xi xi bei bei 2t 3t 4t", "limit", silent],
      ["zhong zhong zhong fa fa fa bai bai bai 2w 2w 8t 8t 8t", "limit", silent],
      ["dong dong dong nan nan nan xi xi xi bei bei bei 2t 2t", "limit", silent], // 大四喜
      ["dong dong dong nan nan nan xi xi xi bei bei bei fa fa", "limit", silent], // 字一色
      ["1o 1o 1o 9o 9o 9o 1t 1t 1t 9t 9t 9t 1w 1w", "limit", silent], // 全么九
      ["2o 2o 2o 2w 2w 2w 5o 5o 5o 5t 5t 5t nan nan", "limit", { ...silent, selfDrawn: true, fullyConcealed: true }],
      ["1o 1o 1o 4o 4o 4o 2w 3w 4w 1t 1t 1t 6o 6o", "limit", { ...silent, winByDoubleKong: true }],
      ["2o 2o 2o 2w 2w 2w 5o 5o 5o 5t 5t 5t nan nan", "limit", { ...silent, kongCount: 4 }],
      ["1w 1w 1w 2w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w", "limit", silent], // 九子連環
      ["1o 1o 1o 4o 4o 4o 2w 3w 4w 1t 1t 1t 6o 6o", "limit", { ...silent, heavenlyHand: true }], // 天糊
      ["1o 1o 1o 4o 4o 4o 2w 3w 4w 1t 1t 1t 6o 6o", "limit", { ...silent, earthlyHand: true }], // 地糊
      ["1o 1o 1t 1w 9o 9t 9w dong nan xi bei zhong fa bai", "limit", silent], // 十三幺
    ];

    it.each(cases)("%s => %o", (tokens, expected, ctx) => {
      const score = scoreHongKongHand(parseHand(tokens), ctx);
      expect(score?.fan).toBe(expected);
    });

    it("adds the oracle's special-config bonuses on top of a 3-fan base hand", () => {
      const base = "1t 1t 1t 5t 5t 5t 7t 8t 9t xi xi xi bei bei";
      const bonuses: [ScoringContext, number][] = [
        [{ ...silent, selfDrawn: true }, 1],
        [{ ...silent, fullyConcealed: true }, 1],
        [{ ...silent, robbingKong: true }, 1],
        [{ ...silent, selfDrawn: true, fullyConcealed: true }, 2],
        [{ ...silent, selfDrawn: true, winByLastCatch: true }, 2],
        [{ ...silent, selfDrawn: true, winByKong: true }, 2],
        [{ ...silent, seatWind: "dong", flowers: [34] }, 1], // 正花 (spring = east)
        [{ ...silent, flowers: [38, 39, 40, 41] }, 2], // 一台花 (four blooms)
        [{ ...silent, noFlowersBonus: true }, 1], // 無花
      ];
      for (const [ctx, bonus] of bonuses) {
        const score = scoreHongKongHand(parseHand(base), ctx);
        expect(score?.fan).toBe(3 + bonus);
      }
    });
  });
});
