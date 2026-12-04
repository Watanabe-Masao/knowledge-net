// 実験計画・分散分析の実験室の計算（src/doe.ts。stats2-course の issue 695）。
// 確かめる対象：平方和の分解（全体＝群の間＋群の中）、F 分布の上側確率・境目（表の値）と H₀ のもとの F の平均、
//   2 群ずつの t 検定のどれかが有意になる割合（独立な 1−0.95^k より小さい・ボンフェローニで約 α 以下）、
//   対にした割り付けと全部くじの分散が理論（④-82・④-54）に近づくこと、大きい店から入れると中心が b×14 ずれること。
// 想定する故障：群の間の平方和に群の大きさを掛け忘れる・F の自由度を取り違える・上側と下側を逆にする・
//   対の差の符号を取り違える・全部くじで群の大きさが変わる。
// 見つけ方：表の値・手で出した値と照らし、起こした分布を標準誤差の5倍の幅で照らす。
// 既存との違い：htest.test.ts は z・t の第1種の過誤。ここは F と割り付け。
import { describe, it, expect } from "vitest";
import { createRandom } from "../src/random";
import {
  anova,
  fSf,
  fPdf,
  fCrit,
  fMean,
  pooledT,
  tTwoSided,
  drawNull,
  anyPairSig,
  BONF_REF,
  MULTI_REF,
  drawShops,
  crdEstimate,
  pairEstimate,
  bigFirstEstimate,
  pairVar,
  crdVar,
  bigFirstBias,
  pairShopsNeeded,
  SHOPS,
} from "../src/doe";

const m = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const v = (xs: number[]) => {
  const mu = m(xs);
  return xs.reduce((a, b) => a + (b - mu) ** 2, 0) / (xs.length - 1);
};

describe("平方和と F", () => {
  it("教材の問題（陳列案 A・B・C）：群の間 56・群の中 24・F 7。全体＝群の間＋群の中", () => {
    const r = anova([
      [20, 22, 24],
      [24, 26, 28],
      [26, 28, 30],
    ]);
    expect(r.ssb).toBeCloseTo(56, 9);
    expect(r.ssw).toBeCloseTo(24, 9);
    expect(r.F).toBeCloseTo(7, 9);
    expect(r.sst).toBeCloseTo(r.ssb + r.ssw, 9);
  });
  it("群の平均を動かしても群の中の平方和は変わらない。群の中を 2 倍で F は 1/4", () => {
    // 群の中のずれ（どの群も和が 0）。群の平均は i×3 などで別に決める
    const base = [
      [1, -1, 2, -2],
      [0, 1, -2, 1],
      [2, -1, 0, -1],
    ];
    const a = anova(base.map((g, i) => g.map((x) => x + i * 3)));
    const b = anova(base.map((g, i) => g.map((x) => x + i * 9)));
    expect(b.ssw).toBeCloseTo(a.ssw, 9);
    const c = anova(base.map((g, i) => g.map((x) => 2 * x + i * 3)));
    expect(c.F).toBeCloseTo(a.F / 4, 9);
  });
  it("F の境目（表の値）と上側確率、密度を積むと上側確率", () => {
    expect(fCrit(2, 15)).toBeCloseTo(3.682, 3);
    expect(fCrit(2, 12)).toBeCloseTo(3.885, 3);
    expect(fCrit(4, 30)).toBeCloseTo(2.69, 2);
    expect(fSf(3.682, 2, 15)).toBeCloseTo(0.05, 3);
    let s = 0;
    const h = 0.0005;
    for (let x = 2 + h / 2; x < 200; x += h) s += fPdf(x, 3, 12) * h;
    expect(s).toBeCloseTo(fSf(2, 3, 12), 3);
  });
  it("H₀ のもとの F の平均は (n−g)/(n−g−2)：3 群 × 6 店で 15/13", () => {
    const r = createRandom(1);
    const N = 6000;
    const fs = Array.from({ length: N }, () => anova(drawNull(r, 3, 6)).F);
    const se = Math.sqrt(v(fs) / N);
    expect(Math.abs(m(fs) - fMean(15))).toBeLessThan(5 * se);
    expect(fMean(15)).toBeCloseTo(15 / 13, 12);
  });
  it("2 群の t は分散をまとめた t（両側の p 値は t 分布から）", () => {
    const { t, df } = pooledT([1, 2, 3], [4, 5, 6]);
    expect(df).toBe(4);
    expect(t).toBeCloseTo(-3 / Math.sqrt(1 * (2 / 3)), 9);
    expect(tTwoSided(2.776, 4)).toBeCloseTo(0.05, 3);
  });
});

describe("多重比較", () => {
  // 対象：画面が「参考」として出す MULTI_REF・BONF_REF（閉じた式がない値）。想定する故障：定数を書き換えた・起こし方
  // （群の数・店の数・t の分散のまとめ方）を変えたのに定数が古い。見つけ方：別の種で 2 万回起こし、標準誤差の 5 倍の幅で照らす。
  // 画面の e2e は観察と「なぜ」の文が同じ数を出すことだけを見る（値の正しさはここ）
  it("5 群 × 7 店で 2 群ずつ 10 通り：どれかが有意は MULTI_REF（約 29%。独立な 40% より小さい）、ボンフェローニは BONF_REF（約 4%）", () => {
    const r = createRandom(7);
    const N = 20000;
    let any = 0,
      bon = 0;
    for (let i = 0; i < N; i++) {
      const g = drawNull(r, 5, 7);
      if (anyPairSig(g, 0.05)) any++;
      if (anyPairSig(g, 0.005)) bon++;
    }
    const p = any / N,
      q = bon / N;
    const se = (v: number) => Math.sqrt((v * (1 - v)) / N);
    expect(Math.abs(p - MULTI_REF)).toBeLessThan(5 * se(MULTI_REF));
    expect(Math.abs(q - BONF_REF)).toBeLessThan(5 * se(BONF_REF));
    expect(MULTI_REF).toBeLessThan(1 - 0.95 ** 10);
    expect(BONF_REF).toBeLessThan(0.05);
  });
});

describe("割り付け", () => {
  it("全部くじの群の大きさは 14・14、対の推定は組の差の平均（効果 2 を足すと中心は 2）", () => {
    const r = createRandom(3);
    const y = drawShops(r, 0.3);
    expect(y.length).toBe(SHOPS);
    const ps = Array.from({ length: 4000 }, () => pairEstimate(r, y, 2));
    const cs = Array.from({ length: 4000 }, () => crdEstimate(r, y, 2));
    expect(Math.abs(m(ps) - 2)).toBeLessThan(5 * Math.sqrt(v(ps) / 4000));
    expect(Math.abs(m(cs) - 2)).toBeLessThan(5 * Math.sqrt(v(cs) / 4000));
  });
  it("理論の分散（週の揺れも引き直す）：対は (b²＋2σ²)/14、全部くじは (b²·順位の分散＋σ²)·4/28。規模の効き方 0 で比は 1", () => {
    const r = createRandom(11);
    for (const b of [0, 0.285]) {
      const N = 6000;
      const ps: number[] = [],
        cs: number[] = [];
      for (let i = 0; i < N; i++) {
        ps.push(pairEstimate(r, drawShops(r, b)));
        cs.push(crdEstimate(r, drawShops(r, b)));
      }
      // 分散の標準誤差の目安：分散×√(2/(N−1))
      expect(Math.abs(v(ps) - pairVar(b))).toBeLessThan(5 * pairVar(b) * Math.sqrt(2 / (N - 1)));
      expect(Math.abs(v(cs) - crdVar(b))).toBeLessThan(5 * crdVar(b) * Math.sqrt(2 / (N - 1)) * 1.5);
    }
    expect(Math.sqrt(pairVar(0) / crdVar(0))).toBeCloseTo(1, 12);
    expect(Math.sqrt(pairVar(0.285) / crdVar(0.285))).toBeCloseTo(0.4, 2);
  });
  it("大きい店から入れると、効果がなくても中心は b×14", () => {
    const r = createRandom(5);
    const xs = Array.from({ length: 4000 }, () => bigFirstEstimate(drawShops(r, 0.1)));
    expect(Math.abs(m(xs) - bigFirstBias(0.1))).toBeLessThan(5 * Math.sqrt(v(xs) / 4000));
  });
  it("要る店の数：似かた 0.75 で 40 店 → 10 店、0.5 で 20 店、0 で 40 店（偶数に切り上げ）", () => {
    expect(pairShopsNeeded(40, 0.75)).toBe(10);
    expect(pairShopsNeeded(40, 0.5)).toBe(20);
    expect(pairShopsNeeded(40, 0)).toBe(40);
    expect(pairShopsNeeded(40, 0.9)).toBe(4);
    expect(pairShopsNeeded(40, 0.72)).toBe(12);
  });
});
