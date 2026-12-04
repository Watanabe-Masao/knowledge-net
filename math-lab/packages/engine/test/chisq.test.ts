// カイ二乗検定の実験室の計算（src/chisq.ts。stats2-course の issue 688）。
// 確かめる対象：Σ(O−E)²÷E と期待度数（教材の例の値）、④-75 の χ²＝z²、④-76 の c 倍、χ² 分布の上側確率（表の値）、
//   起こし方が H₀ の割合を保ち、平均が ④-74 の k−1（家族の大きさ m なら m(k−1)）に近づくこと、計算できない表で止まること。
// 想定する故障：期待度数を行の合計だけで作る・z の合わせた割合を取り違える・上側と下側を逆にする・
//   家族の反例で全体の割合まで変わる・0 の列で NaN を返す。
// 見つけ方：手で出した値（教材の terms.yaml の例）と照らし、性質（fast-check）で表を広く当てる。許す幅は標準誤差の5倍。
// 既存との違い：htest.test.ts は z・t。ここはカイ二乗の統計量と分布。
import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  chiStat,
  gofExpected,
  tableExpected,
  chiTable,
  zTwoProp,
  chi2Sf,
  chi2Pdf,
  drawGof,
  drawTable,
  gofMean,
  chi2Crit,
  gofVar,
  powerTwoProp,
  gofSfExact,
} from "../src/chisq";
import { createRandom } from "../src/random";

describe("統計量と期待度数", () => {
  it("適合度：教材の例（120人・6曜日）で 3.2", () => {
    expect(chiStat([14, 18, 20, 22, 24, 22], gofExpected(120, Array(6).fill(1 / 6)))).toBeCloseTo(3.2, 12);
  });
  it("クロス集計：チラシの例で 8、期待度数はどれも 50", () => {
    expect(
      tableExpected([
        [60, 40],
        [40, 60],
      ]),
    ).toEqual([
      [50, 50],
      [50, 50],
    ]);
    expect(
      chiTable([
        [60, 40],
        [40, 60],
      ]),
    ).toBeCloseTo(8, 12);
  });
  it("実験室の表：30/100 と 45/100 で 4.8、10/50 と 15/50 で 4/3", () => {
    expect(
      chiTable([
        [30, 70],
        [45, 55],
      ]),
    ).toBeCloseTo(4.8, 12);
    expect(
      chiTable([
        [10, 40],
        [15, 35],
      ]),
    ).toBeCloseTo(4 / 3, 12);
  });
  it("行か列の合計が 0 の表は計算できない（null）。期待度数 0 の区分は止まる", () => {
    expect(
      chiTable([
        [0, 0],
        [3, 5],
      ]),
    ).toBeNull();
    expect(
      chiTable([
        [0, 7],
        [0, 5],
      ]),
    ).toBeNull();
    expect(() => chiStat([1, 2], [0, 3])).toThrow();
  });
});

describe("④-75 と ④-76", () => {
  const cell = fc.integer({ min: 0, max: 60 });
  it("2×2 の表では χ²＝z²（z が決まる表で）", () => {
    fc.assert(
      fc.property(cell, cell, cell, cell, (a, b, c, d) => {
        const x = chiTable([
          [a, b],
          [c, d],
        ]);
        const z = a + b > 0 && c + d > 0 ? zTwoProp(a, a + b, c, c + d) : null;
        if (x === null || z === null) return;
        expect(x).toBeCloseTo(z * z, 9);
      }),
    );
  });
  it("z の向き：1行目の割合が小さければ負（−2.19）", () => {
    expect(zTwoProp(30, 100, 45, 100)!).toBeCloseTo(-2.1909, 4);
  });
  it("度数を c 倍すると c 倍", () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(cell, { minLength: 3, maxLength: 3 }), { minLength: 2, maxLength: 3 }),
        fc.integer({ min: 1, max: 5 }),
        (t, c) => {
          const x = chiTable(t);
          if (x === null) return;
          expect(chiTable(t.map((r) => r.map((v) => v * c)))!).toBeCloseTo(c * x, 8);
        },
      ),
    );
  });
});

describe("χ² 分布", () => {
  it("上側 5% の点（表の値）：3.841（1）・5.991（2）・11.070（5）", () => {
    expect(chi2Sf(3.841, 1)).toBeCloseTo(0.05, 3);
    expect(chi2Sf(5.991, 2)).toBeCloseTo(0.05, 3);
    expect(chi2Sf(11.07, 5)).toBeCloseTo(0.05, 3);
    expect(chi2Sf(11.07, 2)).toBeCloseTo(Math.exp(-11.07 / 2), 12); // 自由度2は指数分布
  });
  it("密度を数値で積むと上側確率と合う", () => {
    for (const df of [1, 2, 3, 5]) {
      let s = 0;
      const h = 0.001;
      for (let x = 4 + h / 2; x < 80; x += h) s += chi2Pdf(x, df) * h;
      expect(s).toBeCloseTo(chi2Sf(4, df), 4);
    }
  });
});

describe("起こし方", () => {
  it("同じ種なら同じ度数、合計は n", () => {
    const a = drawGof(createRandom(7), 60, Array(6).fill(1 / 6), 2);
    expect(drawGof(createRandom(7), 60, Array(6).fill(1 / 6), 2)).toEqual(a);
    expect(a.reduce((x, y) => x + y, 0)).toBe(60);
    expect(a.every((v) => v % 2 === 0)).toBe(true);
  });
  it("④-74：平均は k−1、家族の大きさ m なら m(k−1)。全体の割合は H₀ のまま", () => {
    const r = createRandom(11);
    const probs = [0.4, 0.3, 0.2, 0.1];
    for (const m of [1, 2]) {
      const N = 4000;
      let s = 0,
        s2 = 0;
      const tot = [0, 0, 0, 0];
      for (let i = 0; i < N; i++) {
        const o = drawGof(r, 60, probs, m);
        o.forEach((v, j) => (tot[j]! += v));
        const x = chiStat(o, gofExpected(60, probs));
        s += x;
        s2 += x * x;
      }
      const mean = s / N,
        se = Math.sqrt((s2 / N - mean * mean) / N);
      expect(Math.abs(mean - gofMean(4, m))).toBeLessThan(5 * se);
      tot.forEach((v, j) => expect(Math.abs(v / (N * 60) - probs[j]!)).toBeLessThan(0.01));
    }
  });
  it("2×3 の同質性の表：平均は (2−1)(3−1)＝2", () => {
    const r = createRandom(5);
    const N = 3000;
    let s = 0,
      s2 = 0,
      n = 0;
    for (let i = 0; i < N; i++) {
      const x = chiTable(drawTable(r, [100, 100], [0.2, 0.3, 0.5]));
      if (x === null) continue;
      s += x;
      s2 += x * x;
      n++;
    }
    const mean = s / n,
      se = Math.sqrt((s2 / n - mean * mean) / n);
    expect(Math.abs(mean - 2)).toBeLessThan(5 * se);
  });
  it("家族の大きさが n を割り切らなければ止まる", () => {
    expect(() => drawGof(createRandom(1), 60, [0.5, 0.5], 7)).toThrow();
  });
});

describe("境目・分散・検出力", () => {
  it("上側 5% の点は表の値（3.841・5.991・9.488・11.070）", () => {
    expect(chi2Crit(1)).toBeCloseTo(3.8415, 3);
    expect(chi2Crit(2)).toBeCloseTo(5.9915, 3);
    expect(chi2Crit(4)).toBeCloseTo(9.4877, 3);
    expect(chi2Crit(5)).toBeCloseTo(11.0705, 3);
  });
  it("適合度の分散は多項分布からちょうど：起こした分散と標準誤差の5倍の幅で合う（不均等・家族あり）", () => {
    const r = createRandom(21);
    for (const [probs, m] of [
      [[0.4, 0.3, 0.2, 0.1], 1],
      [Array(6).fill(1 / 6), 2],
    ] as const) {
      const N = 6000;
      const xs: number[] = [];
      for (let i = 0; i < N; i++) xs.push(chiStat(drawGof(r, 60, probs, m), gofExpected(60, probs)));
      const mu = xs.reduce((a, b) => a + b, 0) / N;
      const v = xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (N - 1);
      const m4 = xs.reduce((a, b) => a + (b - mu) ** 4, 0) / N;
      const seV = Math.sqrt((m4 - v * v) / N);
      expect(Math.abs(v - gofVar(60, probs, m))).toBeLessThan(5 * seV);
    }
  });
  it("検出力の近似：0.2 と 0.35、80 人ずつで約 0.577（差がなければ 0.05）", () => {
    expect(powerTwoProp(0.2, 0.35, 80)).toBeCloseTo(0.577, 2);
    expect(powerTwoProp(0.3, 0.3, 80)).toBeCloseTo(0.05, 6);
  });
});

describe("ちょうどの上側確率", () => {
  it("小さい場合を全部数え上げた値と合う（n＝4・k＝3）、確率の和は 1", () => {
    // 3^4＝81 通りを数える
    const vals: number[] = [];
    for (let a = 0; a < 81; a++) {
      const o = [0, 0, 0];
      let t = a;
      for (let i = 0; i < 4; i++) {
        o[t % 3]! += 1;
        t = Math.floor(t / 3);
      }
      vals.push(chiStat(o, gofExpected(4, [1 / 3, 1 / 3, 1 / 3])));
    }
    for (const x of [0, 1, 2.5, 4, 8])
      expect(gofSfExact(4, 3, x)).toBeCloseTo(vals.filter((v) => v >= x - 1e-9).length / 81, 12);
  });
  it("60 回・6 面で 11.07 以上は約 4.8%、10 以上は約 7.6%。30 回・6 面（家族 2 なら 5.535 以上）は約 36.8%", () => {
    expect(gofSfExact(60, 6, 11.0705)).toBeCloseTo(0.048, 2);
    expect(gofSfExact(60, 6, 10)).toBeCloseTo(0.0764, 3);
    expect(gofSfExact(30, 6, 11.0705 / 2)).toBeCloseTo(0.368, 2);
  });
});
