// 体験ノートの場面と進み（stats2-course の issue 1085）
import { describe, expect, it } from "vitest";
import { drawnVars, groupPmf, misses, mixed, selfCorr, sumVar, topZ, turnedLine, twoGroups } from "@math-lab/engine";
import { settle, start, nowAt } from "../src/hands/logic";
import { SCENES } from "../src/hands/scenes";
import { HANDS_SCENES } from "../src/hands/types";

const X = [20, 22, 24, 26, 28],
  Y = [30, 34, 35, 40, 41];
const set = { x: X, y: Y, m: 1, min: 0, max: 2, step: 0.1, xlab: "", ylab: "" };
const steps = [
  { do: "通り越す", when: [["side", "=", "通り越した"]] as never, rec: "{m}で{sum}" },
  { do: "戻す", when: [["side", "=", "ちょうど"]] as never, rec: "{m}で{sum}" },
];

describe("体験ノート", () => {
  // 確かめる対象：画面が「描ける」と答える場面の名前と、部品の一覧。想定する故障：場面を足して片方だけに書き、欄が出ない・開くと落ちる
  it("描ける場面の名前は、部品の一覧とちょうど同じ", () => {
    expect([...HANDS_SCENES].sort()).toEqual(Object.keys(SCENES).sort());
  });

  // 確かめる対象：13.2 の数。期待値は手計算（Sxy＝56、Sxx＝40、Syy＝82 → 傾き1.4、最小は 82−56²÷40＝3.6。傾き1なら ずれは −2,0,−1,2,1 で和10）
  it("平均の点を軸に回した線の、ずれの2乗の和", () => {
    expect(turnedLine(X, Y, 1).sum).toBeCloseTo(10, 9);
    expect(turnedLine(X, Y, 1.4).sum).toBeCloseTo(3.6, 9);
    expect(turnedLine(X, Y, 1).best).toBeCloseTo(1.4, 12);
    expect(turnedLine(X, Y, 1).hit).toBe(1);
    expect(turnedLine(X, Y, 1.4).hit).toBe(0);
  });

  // 確かめる対象：手順は順に、指を離した所の値で済む。想定する故障：2番の条件を先に満たすと2番が済み、1番の気づき（通り越すと増える）を飛ばす
  it("いちばん小さい所に先に着いても、通り越すまで進まない", () => {
    const sc = SCENES.line!;
    const first = sc.init(set as never);
    const go = (p: ReturnType<typeof start>, m: number) =>
      settle({ steps }, p, { m }, sc.values(set as never, { m }, first, [...p.tried, { m }]));
    let p = start({ steps, ask: "？" }, first);
    expect(nowAt(start({ steps }, first))).toBe(1); // 予想を置かない体験は、手順の1番から
    p = go(p, 1.4);
    expect([p.pick, nowAt(p)]).toEqual([null, 0]); // まだ済んでいないので、予想も選べるまま
    p = go(p, 1.6);
    expect(p.pick).toBe("");
    expect(p.recs[0]).toBe("1.6で5.2");
    p = go(p, 1.4);
    expect(p.recs[1]).toBe("1.4で3.6");
    expect(nowAt(p)).toBe(3);
  });

  // 確かめる対象：学ぶ人が決める手順（decide）。想定する故障：つまみを離しただけで決めたことになり、何も決めずに「つまり」へ進む
  it("決める手順は、決めるを押すまで済まない", () => {
    const d = {
      steps: [{ do: "決める", when: [["m", ">=", 0]] as never, rec: "{m}に決めた", decide: "この数に決める" }],
    };
    const sc = SCENES.line!;
    const v = sc.values(set as never, { m: 1.2 }, { m: 1 }, [{ m: 1 }, { m: 1.2 }]);
    const p = settle(d, start(d, { m: 1 }), { m: 1.2 }, v);
    expect(p.recs).toEqual([null]);
    expect(settle(d, p, { m: 1.2 }, v, true).recs).toEqual(["1.2に決めた"]);
  });

  // 確かめる対象：今の線と、試した中の最小の線を別の数で出す。想定する故障：最小を通り越したあと、今の傾き1.5を最小と読む（渡辺さん 2026-12-30）
  it("今の線と、試した中でいちばん小さい線は別", () => {
    const sc = SCENES.line!;
    const v = sc.values(set as never, { m: 1.5 }, { m: 1 }, [{ m: 1 }, { m: 1.4 }]);
    expect([v.m!.s, v.sum!.s, v.lowM!.s, v.low!.s]).toEqual(["1.5", "4", "1.4", "3.6"]);
  });

  // 確かめる対象：新しい場面の計算。期待値は手計算（式の取り違え：割る数・足す組・層の人数の向き を見つける）
  it("場面の計算は、手で出した数と合う", () => {
    // 熱心な40店2.4%・ほかの60店3.4%の全体は3.0%
    const all = twoGroups(
      [
        { n: 40, mean: 2.4 },
        { n: 60, mean: 3.4 },
      ],
      0.7,
    ).flat();
    expect(all.reduce((a, b) => a + b, 0) / 100).toBeCloseTo(3, 12);
    // A店 9/10・80/100、B店 20/100・1/10 を合わせると 29/110 と 81/110
    const m = mixed(
      [
        { a: 0.9, b: 0.8 },
        { a: 0.2, b: 0.1 },
      ],
      110,
      110,
      10,
      100,
    );
    expect([m.a * 110, m.b * 110].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([29, 81]);
    // 0,1,−1 のくり返し：偏差の2乗の和4、3つずらした積の和2
    expect(selfCorr([0, 1, -1, 0, 1, -1], 3)).toBeCloseTo(0.5, 12);
    expect([misses([1, 2, 9], 2), misses([1, 2, 9], 4)]).toEqual([
      { abs: 8, sq: 50 },
      { abs: 10, sq: 38 },
    ]);
    // 9人が0、1人が10：平均1、分散9、z＝3（10人の上限）。柵は0
    expect(topZ([0, 0, 0, 0, 0, 0, 0, 0, 0, 10])).toMatchObject({ mean: 1, sd: 3, z: 3, fence: 0 });
    // 同じ種なら同じ標本で、割る数だけが違う（5で割る：4で割る＝4：5）
    const [a, b] = [drawnVars([3, 5, 7, 9, 11], 5, 5, 20, 1), drawnVars([3, 5, 7, 9, 11], 5, 4, 20, 1)];
    a.forEach((v, i) => expect(v * 5).toBeCloseTo(b[i]! * 4, 9));
  });

  // 確かめる対象：作って理解する場面。想定する故障：同じ人が2回入った並びができる・同じ並びを2回数える
  it("もう選んである人を押すと入れ替わり、並びは同じ物を2回数えない", () => {
    const sc = SCENES.groups!,
      g = { names: ["A", "B", "C", "D"], r: 3 } as never;
    const first = sc.init(g),
      next = sc.fix!(g, first, "p1", "C");
    expect(next).toEqual({ p0: "A", p1: "C", p2: "B" });
    expect(sc.values(g, next, first, [first, next, { ...first }]).same!.v).toBe(2);
  });

  // 確かめる対象：山の決め方（正で、両隣より高い）。想定する故障：両隣より高いだけで、重なっていない（負の）所を山と呼ぶ。
  // 2日ずらした自己相関は −1.39÷8.83 で負だが、1日（−2.36）と3日（−2.08）よりは高い（手計算）
  it("自己相関が負なら、両隣より高くても山と言わない", () => {
    const g = { y: [0, 2, 0, 0, 0, 3], lag: 1, max: 4, ylab: "" } as never;
    const at = (lag: number) => SCENES.shift!.values(g, { lag }, { lag: 1 }, []);
    expect(Number(at(2).r!.v)).toBeLessThan(0);
    expect(Number(at(2).r!.v)).toBeGreaterThan(Number(at(2).prev!.v));
    expect(Number(at(2).r!.v)).toBeGreaterThan(Number(at(2).next!.v));
    expect(at(2).peak!.v).toBe("山でない");
    // 正で、両隣より高い所は山（3日ごとに同じ値が戻る）
    const h = { y: [1, 2, 9, 1, 2, 9, 1, 2, 9], lag: 1, max: 6, ylab: "" } as never;
    expect(SCENES.shift!.values(h, { lag: 3 }, { lag: 1 }, []).peak!.v).toBe("山");
  });

  // 確かめる対象：合計の分散への共分散の入り方（教科書 18.7）。想定する故障：組の数の取り違え（n²・n(n−1)/2 のまま）・共分散の2倍を落とす。
  // 期待値は、別の作りで出す：1人の値＝全員に共通の分（分散 c）＋その人だけの分（分散 v−c）なら、合計の分散は n²c＋n(v−c)
  it("合計の分散は、2人の組ごとに共分散の2倍が加わる", () => {
    for (const [n, v, c] of [
      [2, 0.49, 0.09],
      [100, 0.49, 0.09],
      [50, 1, 0.02],
    ] as const)
      expect(sumVar(n, v, c)).toBeCloseTo(n * n * c + n * (v - c), 9);
    const g = { mean: 1.1, v: 0.49, ns: [2, 10, 100], c: 0, max: 0.1, step: 0.005, top: 5, unit: "個" } as never;
    const at = (c: number) => SCENES.together!.values(g, { c }, { c: 0 }, []);
    // 0 では独立と同じ（7個・1倍、「約」を付けない）。0.09 で √940
    expect([at(0).sd100!.s, at(0).r100!.s]).toEqual(["7", "1倍"]);
    expect([at(0.09).sd100!.s, at(0.09).r2!.s, at(0.09).r100!.s, at(0.09).e100!.s]).toEqual([
      "約30.7",
      "約1.09倍",
      "約4.38倍",
      "110",
    ]);
  });

  // 確かめる対象：組でそろって決めるときの、買う人数の分布（教科書 19.4）。想定する故障：組の数と人数の取り違え（人数を n/g で数える・期待値が動く）。
  // 期待値は、別の作りで出す：組を1つずつ足していく（買えば g 人、買わなければ 0 人）
  it("組で決めても期待値は同じで、だれも買わない確率は組の数で決まる", () => {
    for (const g of [1, 2, 4, 5]) {
      let want = new Map([[0, 1]]);
      for (let i = 0; i < 20 / g; i++) {
        const next = new Map<number, number>();
        for (const [k, q] of want)
          for (const [d, r] of [
            [0, 0.8],
            [g, 0.2],
          ] as const)
            next.set(k + d, (next.get(k + d) ?? 0) + q * r);
        want = next;
      }
      groupPmf(20, 0.2, g).forEach((q, k) => expect(q).toBeCloseTo(want.get(k) ?? 0, 9));
    }
    expect(() => groupPmf(20, 0.2, 3)).toThrow();
    const set = { n: 20, p: 0.2, sizes: [1, 2, 4, 5], unit: "人" } as never;
    const at = (g: string) => SCENES.party!.values(set, { g }, { g: "1人ずつ" }, []);
    expect(["1人ずつ", "2人ずつ", "4人ずつ", "5人ずつ"].map((g) => [at(g).zero!.s, at(g).e!.s])).toEqual([
      ["約0.012", "4"],
      ["約0.107", "4"],
      ["約0.328", "4"],
      ["約0.410", "4"],
    ]);
  });
});
