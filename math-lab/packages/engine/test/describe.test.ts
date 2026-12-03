// データの記述統計（describe.ts。stats2-course の issue 673）。
// 確かめる対象と想定する故障：
// 1 決め方の取り違え：四分位数を補間（Excel の QUARTILE など）で出す・n が奇数で真ん中を半分に入れる・分散を n−1 と n で取り違える
//   → 手で数えた例（教材の決め方）と、U08 の S5 の例（10,10,10,10,20 で z＝2）で照らす
// 2 主張の性質が崩れる（④-61〜68）：平均が2乗の和を最小にしない・中央値が絶対値の和を最小にしない・aX＋b で四分位数が入れ替わらない・
//   グループを合わせた分散の分け方の誤り・z の上限を超える → fast-check で、別の求め方（並べ直し・総当たり・つないだデータ）と比べる
// 3 範囲の外で止まらない（値が全部同じで z・平均が0以下で変動係数）
// 既存との違い：draw/data.ts・scatter.ts の中にあった計算は、ここへ寄せた（同じ故障をまとめて見る）。
// 検出の確かめ（2026-12-04）：四分位数で n が奇数のとき真ん中を下の半分に入れる・不偏分散を n で割る、と 1・2 が落ちることを見た
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  cvOf,
  dataMean,
  dataMedian,
  dataQuartiles,
  dataSd,
  dataVar,
  fiveNum,
  pooledGroups,
  sampleSd,
  sumAbsAbout,
  sumSqAbout,
  unbVar,
  zBound,
  zScores,
} from "../src";

const arr = (min: number, max = 9) =>
  fc.array(fc.integer({ min: -50, max: 50 }), { minLength: min, maxLength: max }).map((a) => a.map((v) => v / 2));
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9 * (1 + Math.abs(b)));

describe("データの記述統計（describe）", () => {
  it("1 教材の決め方の例：四分位数は半分ずつの中央値、分散は n と n−1、z は S で割る", () => {
    expect(dataQuartiles([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({ q1: 2.5, q2: 5, q3: 7.5 });
    expect(dataQuartiles([1, 2, 3, 4, 5, 6, 7, 8])).toEqual({ q1: 2.5, q2: 4.5, q3: 6.5 });
    expect(dataQuartiles([9, 1, 5])).toEqual({ q1: 1, q2: 5, q3: 9 });
    // 売場B の5日（spread の s1-dev）：不偏分散 22.5、データの分散 18
    expect(unbVar([4, 7, 10, 13, 16])).toBe(22.5);
    expect(dataVar([4, 7, 10, 13, 16])).toBe(18);
    // U08 の S5：10,10,10,10,20 の 20 の z は 2（S で割る）
    expect(zScores([10, 10, 10, 10, 20]).at(-1)).toBeCloseTo(2, 12);
    const f = fiveNum([1, 2, 3, 4, 5, 6, 7, 8, 30]);
    expect([f.q1, f.q3, f.iqr, f.out]).toEqual([2.5, 7.5, 5, [30]]);
    expect(f.whi).toBe(8);
  });

  it("2a ④-61・62：平均は2乗の和、中央値は絶対値の和を最小にする（どの c と比べても小さくない）", () => {
    fc.assert(
      fc.property(arr(1), fc.integer({ min: -60, max: 60 }), (xs, c) => {
        const m = dataMean(xs);
        close(sumSqAbout(xs, c), sumSqAbout(xs) + xs.length * (m - c) ** 2);
        expect(sumAbsAbout(xs, dataMedian(xs))).toBeLessThanOrEqual(sumAbsAbout(xs, c) + 1e-9);
      }),
    );
  });

  it("2b ④-63：aX＋b で平均・分散は a 倍・a² 倍、中央値は同じ式、a＜0 で Q₁ と Q₃ が入れ替わる、z は符号だけ", () => {
    fc.assert(
      fc.property(arr(2), fc.integer({ min: -3, max: 3 }), fc.integer({ min: -9, max: 9 }), (xs, a, b) => {
        const ys = xs.map((x) => a * x + b);
        close(dataMean(ys), a * dataMean(xs) + b);
        close(unbVar(ys), a * a * unbVar(xs));
        close(dataMedian(ys), a * dataMedian(xs) + b);
        const qx = dataQuartiles(xs),
          qy = dataQuartiles(ys);
        if (a >= 0) {
          close(qy.q1, a * qx.q1 + b);
          close(qy.q3, a * qx.q3 + b);
        } else {
          close(qy.q1, a * qx.q3 + b);
          close(qy.q3, a * qx.q1 + b);
        }
        if (a !== 0 && dataSd(xs) > 0) zScores(ys).forEach((z, i) => close(z, Math.sign(a) * zScores(xs)[i]!));
      }),
    );
  });

  it("2c ④-64：変動係数は a 倍で変わらず、正の b を足すと小さくなる", () => {
    const xs = [8, 10, 12, 14];
    close(cvOf(xs.map((x) => 3 * x)), cvOf(xs));
    expect(cvOf(xs.map((x) => x + 5))).toBeLessThan(cvOf(xs));
    close(cvOf(xs), sampleSd(xs) / 11);
  });

  it("2d ④-66：グループを合わせた平均と分散（N で割る）は、つないだデータで直接出した値と同じ", () => {
    fc.assert(
      fc.property(fc.array(arr(1, 6), { minLength: 1, maxLength: 4 }), (gs) => {
        const all = gs.flat(),
          p = pooledGroups(gs);
        close(p.mean, dataMean(all));
        close(p.variance, dataVar(all));
      }),
    );
  });

  it("2e ④-68：z は √(n−1)（s なら (n−1)/√n）を超えず、1つ以外が等しいとき届く", () => {
    fc.assert(
      fc.property(arr(2, 12), (xs) => {
        if (!(dataSd(xs) > 0)) return;
        const n = xs.length;
        for (const z of zScores(xs)) expect(Math.abs(z)).toBeLessThanOrEqual(zBound(n) + 1e-9);
        for (const z of zScores(xs, "s")) expect(Math.abs(z)).toBeLessThanOrEqual(zBound(n, "s") + 1e-9);
      }),
    );
    for (const n of [2, 3, 5, 10]) {
      const xs = [...Array(n - 1).fill(0), 1];
      close(zScores(xs).at(-1)!, zBound(n));
      close(zScores(xs, "s").at(-1)!, zBound(n, "s"));
    }
  });

  it("3 範囲の外は理由を言って止まる", () => {
    expect(() => zScores([3, 3, 3])).toThrow(/0/);
    expect(() => cvOf([-1, 1, -2])).toThrow(/正/);
    expect(() => unbVar([5])).toThrow(/2/);
    expect(() => dataMean([])).toThrow(/1/);
    expect(() => dataMean([1, Number.NaN])).toThrow(/有限/);
  });
});
