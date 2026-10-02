import { describe, expect, it } from "vitest";
import { ScoringContext, lockedInFan, scoreHongKongHand } from "./hongkong-scoring.js";
import { parseHand, parseTile } from "./tiles.js";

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

  it("scores an all-chi hand at 1 fan", () => {
    const hand = parseHand("1w 2w 3w 4t 5t 6t 7o 8o 9o 2o 3o 4o dong dong");
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(1);
    expect(names(score!.entries)).toEqual(["All Chi"]);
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
      ["All Chi", "Fully Concealed Hand", "Zimo (self-draw)"].sort(),
    );
  });

  it("scores a hand that is both all-pengs and pure-suit", () => {
    const hand = parseHand("1w 1w 1w 4w 4w 4w 7w 7w 7w 2w 2w 2w 5w 5w");
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(10);
    expect(names(score!.entries)).toEqual(["All One Suit", "All Pengs"].sort());
  });

  it("scores mixed one suit (one suit + honors)", () => {
    const hand = parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w dong dong dong zhong zhong");
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(3);
    expect(names(score!.entries)).toEqual(["Mixed One Suit"]);
  });

  it("does not treat seven pairs as a winning shape", () => {
    const hand = parseHand("1w 1w 3w 3w 5w 5w 7t 7t 9t 9t dong dong zhong zhong");
    expect(scoreHongKongHand(hand, silent)).toBeNull();
  });

  it("scores thirteen orphans as a limit hand", () => {
    const hand = parseHand(
      "1w 9w 1t 9t 1o 9o dong nan xi bei zhong fa bai 1w",
    );
    const score = scoreHongKongHand(hand, silent);
    expect(score).toMatchObject({
      fan: "limit",
      entries: [{ name: "Thirteen Orphans", fan: "limit" }],
    });
  });

  it("suppresses the individual dragon bonus for pengs already counted in Small Three Dragons", () => {
    // 小三元 = 5, not 5 + 1 + 1: dragon-peng bonuses don't stack on top.
    const hand = parseHand(
      "zhong zhong zhong fa fa fa bai bai 1w 2w 3w 4t 5t 6t",
    );
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(5);
    expect(names(score!.entries)).toEqual(["Small Three Dragons"]);
  });

  it("still stacks All Pengs with Small Three Dragons (only the per-dragon bonus is suppressed)", () => {
    // 小三元 對對糊 = 5 + 3: All Pengs still stacks.
    const hand = parseHand(
      "zhong zhong zhong fa fa fa bai bai 2w 2w 2w 8t 8t 8t",
    );
    const score = scoreHongKongHand(hand, silent);
    expect(score?.fan).toBe(8);
    expect(names(score!.entries)).toEqual(["All Pengs", "Small Three Dragons"].sort());
  });

  it("scores Great Three Dragons at 8 fan in place of its dragon pengs, adding other bonuses", () => {
    const hand = parseHand(
      "zhong zhong zhong fa fa fa bai bai bai 1w 2w 3w 9t 9t",
    );
    const score = scoreHongKongHand(hand, {
      ...silent,
      selfDrawn: true,
      fullyConcealed: true,
    });
    expect(score?.fan).toBe(10);
    expect(names(score!.entries)).toEqual(["Fully Concealed Hand", "Great Three Dragons", "Zimo (self-draw)"]);
  });

  it("scores Small Four Winds at 6 fan in place of its seat and prevalent wind pengs", () => {
    // A suited 4th set, so it isn't also an All Honors (字一色) hand.
    const hand = parseHand(
      "dong dong dong nan nan nan xi xi xi 1w 1w 1w bei bei",
    );
    const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", prevalentWind: "nan" });
    expect(score?.fan).toBe(13);
    expect(names(score!.entries)).toEqual(["All Pengs", "Mixed One Suit", "Mixed Orphans", "Small Four Winds"]);
  });

  it("treats Great Four Winds as a limit hand", () => {
    const hand = parseHand(
      "dong dong dong nan nan nan xi xi xi bei bei bei 5w 5w",
    );
    const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", prevalentWind: "dong" });
    expect(score).toMatchObject({
      fan: "limit",
      entries: [{ name: "Great Four Winds", fan: "limit" }],
    });
  });

  it("stacks seat wind and prevalent wind as two separate bonuses when they coincide", () => {
    // Two independent one-fan entries, matching the reference implementation.
    const hand = parseHand("dong dong dong 1w 2w 3w 4t 5t 6t 7o 8o 9o 5o 5o");
    const score = scoreHongKongHand(hand, { ...silent, seatWind: "dong", prevalentWind: "dong" });
    expect(score?.fan).toBe(2);
    expect(names(score!.entries)).toEqual(["Prevalent Wind", "Seat Wind"]);
  });

  // Cases from hk-mahjong-hand-calculation's FaanCalculation.test.ts (MIT),
  // with Unicode tiles decoded to this engine's notation.
  describe("oracle cases (hk-mahjong-hand-calculation)", () => {
    const cases: [string, string, number][] = [
      ["雞糊 (no pattern)", "1o 1o 1o 4o 4o 4o 2w 3w 4w 1t 1t 1t 6o 6o", 0],
      ["平糊 (all chi)", "1o 2o 3o 1t 2t 3t 1w 2w 3w 4w 5w 6w 7w 7w", 1],
      [
        "混一色 (mixed one suit)",
        "1t 1t 1t 5t 5t 5t 7t 8t 9t xi xi xi bei bei",
        3,
      ],
      [
        "混一色 對對糊 (mixed one suit + all pengs)",
        "1t 1t 1t 5t 5t 5t 8t 8t 8t xi xi xi bei bei",
        6,
      ],
      [
        "對對糊 有中發白 (all pengs, one dragon)",
        "2o 2o 2o 2w 2w 2w 5o 5o 5o bai bai bai nan nan",
        4,
      ],
      [
        "對對糊 無中發白 (all pengs, no dragons)",
        "2o 2o 2o 2w 2w 2w 5o 5o 5o 5t 5t 5t nan nan",
        3,
      ],
      [
        "花么 (mixed orphans + all pengs)",
        "dong dong dong 9w 9w 9w 9t 9t 9t 1o 1o 1o bei bei",
        4,
      ],
      [
        "清一色 (pure one suit)",
        "1w 1w 1w 3w 3w 3w 5w 5w 5w 7w 8w 9w 9w 9w",
        7,
      ],
      [
        "清一色 平糊 (pure one suit + all chi)",
        "1o 2o 3o 2o 3o 4o 4o 5o 6o 7o 8o 9o 9o 9o",
        8,
      ],
    ];

    it.each(cases)("%s => %d fan", (_label, tokens, expectedFan) => {
      const score = scoreHongKongHand(parseHand(tokens), silent);
      expect(score?.fan).toBe(expectedFan);
    });
  });

  describe("gangs", () => {
    it("scores four gangs + pair as the All Gangs limit hand", () => {
      // Four pengs (each standing in for a gang, already reduced) + pair.
      const hand = parseHand(
        "1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 4w dong dong",
      );
      const score = scoreHongKongHand(hand, { ...silent, gangCount: 4 });
      expect(score?.fan).toBe("limit");
      expect(names(score!.entries)).toEqual(["All Gangs"]);
    });

    it("scores win-by-gang as 2 fan instead of a normal self-pick", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, {
        ...silent,
        selfDrawn: true,
        winByGang: true,
      });
      expect(names(score!.entries)).toContain("Win by Gang");
      expect(score!.entries.find((e) => e.name === "Win by Gang")!.fan).toBe(2);
      expect(names(score!.entries)).not.toContain("Zimo (self-draw)");
    });

    it("adds 1 fan for robbing a gang", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, { ...silent, robbingGang: true });
      expect(score!.entries.find((e) => e.name === "Robbing the Gang")!.fan).toBe(1);
    });

    it("scores Win by Double Gang at 8 fan in place of the self-draw fan", () => {
      const hand = parseHand("1w 1w 1w 2w 3w 4w 5w 6w 7w 8w 8w 8w 9w 9w");
      const score = scoreHongKongHand(hand, { ...silent, selfDrawn: true, winByGang: true, winByDoubleGang: true });
      expect(score?.fan).toBe(15);
      expect(names(score!.entries)).toEqual(["All One Suit", "Win by Double Gang"]);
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

    it("counts concealed gangs toward Four Concealed Pengs", () => {
      const hand = parseHand("2w 2w 2w 3w 3w 3w 4w 4w 4w 5w 5w");
      const gang = { kind: "gang" as const, tiles: [parseTile("1t"), parseTile("1t"), parseTile("1t"), parseTile("1t")], exposed: false };
      const score = scoreHongKongHand(hand, { ...silent, selfDrawn: true }, [gang]);
      expect(score?.fan).toBe(8);
      expect(names(score!.entries)).toEqual(["Four Concealed Pengs"]);
    });

    it("scores four pengs won on a discard as All Pengs, not Four Concealed Pengs", () => {
      const hand = parseHand("1t 1t 1t 2w 2w 2w 3w 3w 3w 4w 4w 4w 5w 5w");
      const score = scoreHongKongHand(hand, { ...silent, fullyConcealed: true });
      expect(names(score!.entries)).toContain("All Pengs");
      expect(names(score!.entries)).not.toContain("Four Concealed Pengs");
    });

    it("scores Four Concealed Pengs (坎坎胡) at 8 fan in place of All Pengs, Zimo and Fully Concealed", () => {
      const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w 4w 4w 4w 5w 5w");
      const score = scoreHongKongHand(hand, {
        ...silent,
        selfDrawn: true,
        fullyConcealed: true,
      });
      expect(score?.fan).toBe(15);
      expect(names(score!.entries)).toEqual(["All One Suit", "Four Concealed Pengs"]);
    });

    it("scores mixed orphans (花幺) at 1 fan alongside all pengs", () => {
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

  describe("oracle cases (hk-mahjong-hand-calculation)", () => {
    // Fan values from the oracle's FaanCalculation.test.ts. Tile notation maps
    // its Unicode tiles: 1m..9m → 1w..9w, 1p..9p → 1o..9o, 1s..9s → 1t..9t,
    // E/S/W/N/White/Green/Red → dong/nan/xi/bei/bai/fa/zhong. The oracle scores Great Three
    // Dragons, Small Four Winds, Win by Double Gang and Four Concealed Pengs as limits; this game
    // gives them fixed fan.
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
      ["fa fa fa bai bai bai 3w 3w 3w 4w 4w 4w zhong zhong", 11, { ...silent, gangCount: 1 }], // 小三元 混一色 對對糊 (with gang)
      ["1w 1w 1w 3w 3w 3w 5w 5w 5w 7w 8w 9w 9w 9w", 7, silent], // 清一色
      ["1w 1w 1w 3w 3w 3w 5w 5w 5w 7w 7w 9w 9w 9w", 10, silent], // 清一色 對對糊
      ["1o 2o 3o 2o 3o 4o 4o 5o 6o 7o 8o 9o 9o 9o", 8, silent], // 清一色 平糊
      ["dong dong dong nan nan nan xi xi xi bei bei bei 2t 2t", "limit", silent], // 大四喜
      ["dong dong dong nan nan nan xi xi xi bei bei bei fa fa", "limit", silent], // 字一色
      ["1o 1o 1o 9o 9o 9o 1t 1t 1t 9t 9t 9t 1w 1w", "limit", silent], // 全么九
      ["2o 2o 2o 2w 2w 2w 5o 5o 5o 5t 5t 5t nan nan", "limit", { ...silent, gangCount: 4 }], // 十八羅漢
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
        [{ ...silent, robbingGang: true }, 1],
        [{ ...silent, selfDrawn: true, fullyConcealed: true }, 2],
        [{ ...silent, selfDrawn: true, winByLastCatch: true }, 2],
        [{ ...silent, selfDrawn: true, winByGang: true }, 2],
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

describe("lockedInFan", () => {
  const peng = (...tokens: string[]) => ({ kind: "peng" as const, tiles: tokens.map(parseTile) });
  const gang = (...tokens: string[]) => ({ kind: "gang" as const, tiles: tokens.map(parseTile) });
  const chi = (...tokens: string[]) => ({ kind: "chi" as const, tiles: tokens.map(parseTile) });

  it("is zero with no melds or flowers", () => {
    expect(lockedInFan([], [], "nan", "bei")).toEqual({ fan: 0, entries: [] });
  });

  it("credits a dragon peng regardless of seat/prevalent wind", () => {
    const result = lockedInFan([peng("fa", "fa", "fa")], [], "nan", "bei");
    expect(result.fan).toBe(1);
    expect(result.entries).toEqual([{ name: "Green Dragon", fan: 1, tiles: [parseTile("fa"), parseTile("fa"), parseTile("fa")] }]);
  });

  it("credits a dragon gang the same as a peng", () => {
    const result = lockedInFan([gang("zhong", "zhong", "zhong", "zhong")], [], "nan", "bei");
    expect(result.fan).toBe(1);
    expect(result.entries[0]!.name).toBe("Red Dragon");
  });

  it("ignores a chi even of dragon-adjacent tiles", () => {
    expect(lockedInFan([chi("1w", "2w", "3w")], [], "nan", "bei")).toEqual({ fan: 0, entries: [] });
  });

  it("credits a wind peng only when it matches seat or prevalent wind", () => {
    expect(lockedInFan([peng("xi", "xi", "xi")], [], "nan", "bei").fan).toBe(0);
    expect(lockedInFan([peng("nan", "nan", "nan")], [], "nan", "bei").fan).toBe(1);
    expect(lockedInFan([peng("bei", "bei", "bei")], [], "nan", "bei").fan).toBe(1);
  });

  it("stacks both bonuses when seat and prevalent wind are the same", () => {
    const result = lockedInFan([peng("dong", "dong", "dong")], [], "dong", "dong");
    expect(result.fan).toBe(2);
    expect(result.entries.map((e) => e.name).sort()).toEqual(["Prevalent Wind", "Seat Wind"]);
  });

  it("credits a flower only when it matches the seat's own number", () => {
    // Flower ids 34-37 are seasons in East/South/West/North seat order.
    const east = lockedInFan([], [34], "dong", "bei");
    expect(east.fan).toBe(1);
    expect(east.entries).toEqual([{ name: "Flower", fan: 1, tiles: [34] }]);
    expect(lockedInFan([], [34], "nan", "bei").fan).toBe(0);
  });

  it("credits the complete-seasons bonus instead of four individual flowers", () => {
    const result = lockedInFan([], [34, 35, 36, 37], "dong", "bei");
    expect(result.fan).toBe(2);
    expect(result.entries).toEqual([{ name: "Complete Seasons", fan: 2, tiles: [34, 35, 36, 37] }]);
  });

  it("sums melds and flowers together", () => {
    // Flower id 35 is seat index 1 (nan), matching the seatWind below.
    const result = lockedInFan([peng("fa", "fa", "fa"), peng("nan", "nan", "nan")], [35], "nan", "bei");
    expect(result.fan).toBe(3); // Green Dragon (1) + Seat Wind (1) + Flower (1)
  });
});

describe("fixed meld scoring", () => {
  it("does not award All Pengs by rearranging an exposed chi", () => {
    const meld = { kind: "chi" as const, tiles: ["3w", "4w", "5w"].map(parseTile), exposed: true };
    const result = scoreHongKongHand(parseHand("3w 4w 5w 3w 4w 5w dong dong dong bei bei"), silent, [meld]);
    expect(result).toMatchObject({ fan: 3, entries: [{ name: "Mixed One Suit", fan: 3 }] });
  });

  it.each(["peng", "gang"] as const)("does not rearrange a fixed %s into chis", kind => {
    const meld = { kind, tiles: Array(kind === "gang" ? 4 : 3).fill(parseTile("3w")), exposed: true };
    const result = scoreHongKongHand(parseHand("4w 4w 4w 5w 5w 5w 2t 3t 4t bei bei"), silent, [meld]);
    expect(result).toEqual({ fan: 0, entries: [] });
  });

  it("does not award Nine Gates to a hand with a fixed meld", () => {
    const meld = { kind: "peng" as const, tiles: Array(3).fill(parseTile("1w")), exposed: true };
    const result = scoreHongKongHand(parseHand("1w 2w 3w 4w 5w 6w 7w 8w 9w 9w 9w"), silent, [meld]);
    expect(result?.fan).toBe(7);
  });
});

describe("entry evidence", () => {
  it("attaches the meld tiles to a dragon peng and the winning tile to self-draw", () => {
    const hand = parseHand("zhong zhong zhong 2w 3w 4w 5t 6t 7t 7o 8o 9o 1t 1t");
    const score = scoreHongKongHand(hand, { ...silent, selfDrawn: true, winningTile: parseTile("4w") })!;
    expect(score.entries.find((e) => e.name === "Red Dragon")!.tiles).toEqual(Array(3).fill(parseTile("zhong")));
    expect(score.entries.find((e) => e.name === "Zimo (self-draw)")!.tiles).toEqual([parseTile("4w")]);
  });

  it("attaches the sets but not the pair to All Pengs", () => {
    const hand = parseHand("1w 1w 1w 2w 2w 2w 3w 3w 3w zhong zhong zhong 9o 9o");
    const score = scoreHongKongHand(hand, silent)!;
    const tiles = score.entries.find((e) => e.name === "All Pengs")!.tiles;
    expect(tiles).toHaveLength(12);
    expect(tiles).not.toContain(parseTile("9o"));
  });

  it("distinguishes pair copies from the same tile in a chi", () => {
    const hand = parseHand("1w 2w 3w 1w 1w 4t 5t 6t 1o 2o 3o 7o 8o 9o");
    const tiles = scoreHongKongHand(hand, silent)!.entries.find((e) => e.name === "All Chi")!.tiles;
    expect(tiles.filter((t) => t === parseTile("1w"))).toHaveLength(1);
  });
});
