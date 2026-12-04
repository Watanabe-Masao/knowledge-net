// 事象と確率の計算（events.ts。stats2-course の issue 680）。
// 確かめる対象と想定する故障：
// 1 理論の式の取り違え（主張 ④-69〜72・④-32・④-23）：和の組の数・加法定理で重なりを引き忘れる・独立の判定を排反と取り違える・
//   ベイズの分母・戻さない取り出しの k 回目 → 独立な求め方（全部の場合の数え上げ・分数の手計算）と照らす
// 2 起こし方の誤り（rollDie の端・雨の連鎖の周辺確率がずれる・袋の並べ方の偏り）→ 多くの回数で理論との差が標準誤差の5倍以内か
// 3 範囲の外で止まらない（p・n・pi・stay・袋の玉の数）
// 既存との違い：describe.ts（データの記述）とは別の計算。lab.ts の streak（二項の引きずり）とは仕組みが違う（周辺の確率を保つ連鎖）。
// 検出の確かめ（2026-12-04）：dieEvents の independent を ab===0 にする・markovDry の分母を pi にする・urnKthRed を (red−1)÷(red＋blue−1) にすると、
//   それぞれ落ちることを見た
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  atLeastOnce,
  binomSf,
  markovMinTrials,
  minTrials,
  binomCdf,
  classical,
  createRandom,
  DIE,
  dieEvents,
  markovAtLeastOnce,
  markovDays,
  markovDry,
  pairSumWays,
  posterior,
  rollDie,
  urnKthRed,
  urnOrder,
  urnSecondRedGiven,
} from "../src";

const within5se = (hit: number, n: number, p: number) =>
  Math.abs(hit / n - p) <= 5 * Math.sqrt((p * (1 - p)) / n) + 1e-12;

describe("理論の式（数え上げと照らす）", () => {
  it("2つのさいころの和：7 は 6 組・12 は 1 組、全部で 36 組（④-69）", () => {
    const w = pairSumWays();
    expect(w[7]).toBe(6);
    expect(w[12]).toBe(1);
    expect(w.reduce((a, b) => a + b, 0)).toBe(36);
    expect(classical([1, 2, 3, 4, 5, 6], (x) => x % 2 === 0)).toBe(0.5);
  });
  it("どの A・B（さいころの目の部分集合）でも、加法定理＝数え上げ、独立の判定＝P(A∩B)＝P(A)P(B)、排反で確率が正なら独立でない（④-32・④-71）", () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 63 }), fc.integer({ min: 0, max: 63 }), (ma, mb) => {
        const inA = (x: number) => ((ma >> (x - 1)) & 1) === 1,
          inB = (x: number) => ((mb >> (x - 1)) & 1) === 1;
        const e = dieEvents(inA, inB);
        expect(e.addition).toBeCloseTo(e.pAorB, 12);
        expect(e.independent).toBe(Math.abs(e.pAB - e.pA * e.pB) < 1e-12);
        if (e.exclusive && e.pA > 0 && e.pB > 0) expect(e.independent).toBe(false);
      }),
    );
    // 問いの場面：偶数と4以上は重なるが独立でない・偶数と4以下は独立・偶数と奇数は排反
    const even = (x: number) => x % 2 === 0;
    expect(dieEvents(even, (x) => x >= 4).pAorB).toBeCloseTo(2 / 3, 12);
    expect(dieEvents(even, (x) => x <= 4).independent).toBe(true);
    expect(dieEvents(even, (x) => x % 2 === 1).independent).toBe(false);
  });
  it("少なくとも1回：n＝1 で p、4 回の 6 は 671/1296（④-70）", () => {
    expect(atLeastOnce(1 / 6, 4)).toBeCloseTo(671 / 1296, 12);
    fc.assert(
      fc.property(fc.double({ min: 0, max: 1, noNaN: true }), (p) => {
        expect(Math.abs(atLeastOnce(p, 1) - p)).toBeLessThan(1e-12);
      }),
    );
  });
  it("雨が続きやすい：晴れの次の雨は pi(1−stay)÷(1−pi)、4日で少なくとも1日は全部の場合の数え上げと同じ", () => {
    const pi = 0.3,
      stay = 0.6;
    const q = markovDry(pi, stay);
    expect(q).toBeCloseTo(6 / 35, 12);
    // 数え上げ：2⁴ 通りの雨・晴れの並びの確率を足す
    let none = 0;
    for (let m = 0; m < 16; m++) {
      const d = [0, 1, 2, 3].map((i) => ((m >> i) & 1) === 1);
      let pr = d[0] ? pi : 1 - pi;
      for (let i = 1; i < 4; i++) {
        const p1 = d[i - 1] ? stay : q;
        pr *= d[i] ? p1 : 1 - p1;
      }
      if (!d.some(Boolean)) none += pr;
    }
    expect(markovAtLeastOnce(pi, stay, 4)).toBeCloseTo(1 - none, 12);
    expect(markovAtLeastOnce(pi, stay, 1)).toBeCloseTo(pi, 12);
    // stay＝pi なら独立と同じ
    expect(markovAtLeastOnce(pi, pi, 4)).toBeCloseTo(atLeastOnce(pi, 4), 12);
  });
  it("ベイズ：雨 0.3・傘｜雨 0.9・傘｜晴 0.2 で 27/41、雨 0.1 で 1/3（④-23）", () => {
    expect(posterior(0.3, 0.9, 0.2)).toBeCloseTo(27 / 41, 12);
    expect(posterior(0.1, 0.9, 0.2)).toBeCloseTo(1 / 3, 12);
  });
  it("戻さずに取る：赤2・青3 の全部の並べ方（10 通り）で、どの回も赤は 4 通り（④-72）・1回目を知った2回目は 1/4 と 2/4", () => {
    const orders: boolean[][] = [];
    for (let a = 0; a < 5; a++)
      for (let b = a + 1; b < 5; b++) orders.push([0, 1, 2, 3, 4].map((i) => i === a || i === b));
    for (let k = 1; k <= 5; k++)
      expect(orders.filter((o) => o[k - 1]).length / orders.length).toBeCloseTo(urnKthRed(2, 3, k), 12);
    expect(urnSecondRedGiven(2, 3, true)).toBeCloseTo(1 / 4, 12);
    expect(urnSecondRedGiven(2, 3, false)).toBeCloseTo(2 / 4, 12);
    // 全確率：2/5×1/4＋3/5×2/4＝2/5
    expect(0.4 * urnSecondRedGiven(2, 3, true) + 0.6 * urnSecondRedGiven(2, 3, false)).toBeCloseTo(
      urnKthRed(2, 3, 2),
      12,
    );
  });
});

describe("逆算：目標に届くいちばん少ない回数（応用）", () => {
  it("1回 0.2 で 90%：10 回は足りず 11 回。続きやすい（0.6）と 21 回（20 回は足りない）", () => {
    expect(minTrials(0.2, 0.9)).toBe(11);
    expect(atLeastOnce(0.2, 10)).toBeLessThan(0.9);
    expect(markovMinTrials(0.2, 0.6, 0.9)).toBe(21);
    expect(markovAtLeastOnce(0.2, 0.6, 20)).toBeLessThan(0.9);
    expect(markovAtLeastOnce(0.2, 0.6, 11)).toBeCloseTo(1 - 0.8 * 0.9 ** 10, 12);
  });
  it("どの p・target でも、返した n は届き、n−1 は届かない（いちばん少ない）", () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 0.99, noNaN: true }),
        fc.double({ min: 0.01, max: 0.99, noNaN: true }),
        (p, t) => {
          const n = minTrials(p, t)!;
          expect(atLeastOnce(p, n)).toBeGreaterThanOrEqual(t - 1e-12);
          if (n > 1) expect(atLeastOnce(p, n - 1)).toBeLessThan(t);
        },
      ),
    );
  });
  it("p＝0 では届かない", () => {
    expect(minTrials(0, 0.5, 50)).toBeUndefined();
  });
});

describe("二項分布の累積（頻度の文）", () => {
  it("小さい n で直接の和と同じ・端は 0 と 1", () => {
    const pmf = (n: number, p: number, j: number) => {
      let c = 1;
      for (let i = 0; i < j; i++) c = (c * (n - i)) / (i + 1);
      return c * p ** j * (1 - p) ** (n - j);
    };
    for (const [n, p, k] of [
      [10, 0.3, 2],
      [7, 0.5177, 3],
      [20, 0.9, 17],
    ] as const) {
      let s = 0;
      for (let j = 0; j <= k; j++) s += pmf(n, p, j);
      expect(binomCdf(n, p, k)).toBeCloseTo(s, 12);
    }
    expect(binomCdf(10, 0.3, -1)).toBe(0);
    // 上の値の確率：小さい n で 1−累積と同じ、累積と足して 1。1−累積では消える小さい値も出す
    for (const k of [0, 1, 3, 7, 10, 11])
      expect(binomSf(10, 0.3, k) + (k >= 1 ? binomCdf(10, 0.3, k - 1) : 0)).toBeCloseTo(1, 12);
    expect(binomSf(1000, 0.18, 300)).toBeGreaterThan(0);
    expect(1 - binomCdf(1000, 0.18, 299)).toBeLessThan(binomSf(1000, 0.18, 300) * 10 + 1e-15);
    expect(binomCdf(10, 0.3, 10)).toBe(1);
    // 大きい n でもあふれない（正規近似と近い）
    expect(binomCdf(20000, 0.5, 10000)).toBeGreaterThan(0.5);
    expect(binomCdf(20000, 0.5, 10000)).toBeLessThan(0.51);
  });
});

describe("起こし方（多くの回数で理論に近づく）", () => {
  it("さいころは 1〜6 だけで、どの目も 1/6", () => {
    const r = createRandom(7);
    const c = new Array<number>(7).fill(0);
    const N = 60000;
    for (let i = 0; i < N; i++) c[rollDie(r)]! += 1;
    expect(c[0]).toBe(0);
    for (const x of DIE) expect(within5se(c[x]!, N, 1 / 6)).toBe(true);
  });
  it("雨の連鎖：どの日も雨の割合は pi のまま、4日で少なくとも1日は理論どおり", () => {
    const r = createRandom(11);
    const N = 20000;
    const day = [0, 0, 0, 0];
    let any = 0;
    for (let i = 0; i < N; i++) {
      const d = markovDays(r, 4, 0.3, 0.6);
      d.forEach((x, j) => (day[j]! += x ? 1 : 0));
      if (d.some(Boolean)) any++;
    }
    for (const h of day) expect(within5se(h, N, 0.3)).toBe(true);
    expect(within5se(any, N, markovAtLeastOnce(0.3, 0.6, 4))).toBe(true);
  });
  it("袋：どの回も赤の割合は r÷(r＋b)", () => {
    const r = createRandom(3);
    const N = 20000;
    const k = [0, 0, 0, 0, 0];
    for (let i = 0; i < N; i++) urnOrder(r, 2, 3).forEach((x, j) => (k[j]! += x ? 1 : 0));
    for (const h of k) expect(within5se(h, N, 0.4)).toBe(true);
  });
});

describe("範囲の外で止まる", () => {
  it("p・n・pi・stay・袋の玉の数", () => {
    expect(() => atLeastOnce(1.2, 3)).toThrow();
    expect(() => atLeastOnce(0.5, 0)).toThrow();
    expect(() => markovDry(0, 0.5)).toThrow();
    expect(() => markovDry(0.8, 0)).toThrow(); // 晴れの次の雨が 4 になる
    expect(() => posterior(0, 0.9, 0)).toThrow();
    expect(() => urnKthRed(0, 0, 1)).toThrow();
    expect(() => urnKthRed(2, 3, 6)).toThrow();
    expect(urnKthRed(0, 3, 2)).toBe(0);
    expect(() => urnSecondRedGiven(0, 3, true)).toThrow();
  });
});
