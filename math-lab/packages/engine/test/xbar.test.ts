// 標本平均の実験（中心極限定理の実験室。stats2-course の issue 609）。
// 確かめる対象と想定する故障：
// 1 母集団の理論の値の誤り（平均・標準偏差・歪度の式）：種つきで 20 万人分を取った値と比べる（標準誤差の5倍。式と別の道）
// 2 X̄ の理論（σ/√n・歪度÷√n）の誤り、n で割り忘れ：組を 4000 回取り、平均・標準偏差・±2×標準誤差の割合を理論と比べる
// 3 再現できない（Math.random）：同じ種なら同じ並び
// 4 反例の仕組み（組の全員に同じ上乗せ）が独立の場合と区別できない：共通の上乗せは n を増やしても縮まず、1人ずつ別々の上乗せは √((σ²＋τ²)/n) まで縮む
// 5 範囲の外で黙って数を返す：理由つきで止まる
// 6 ±c×標準誤差に入る正確な確率（B-02 の照らし）の誤り：手で求めた値（二項の和・指数 n＝1）と、種つきで 20 万組を取った割合の両方と比べる
// 検出の確かめ（6。2026-11-30）：さいころの目を 0〜5 にする・二山の平均の標準偏差を √n で割り忘れる・二項の p の項を落とすと落ちることを見た
// 検出の確かめ（2026-11-30）：標準誤差を σ÷n にすると 2 が、共通の上乗せを入れない・1人ずつの上乗せを入れないと 4 が、ベルヌーイの歪度の分子を (1−p) にすると 1 が落ちることを見た
import { describe, expect, it } from "vitest";
import {
  checkPopulation,
  createRandom,
  normal,
  popDensity,
  popMoments,
  sampleMean,
  sampleOne,
  summarizeMeans,
  xbarTheory,
  xbarWithin,
  type Population,
} from "../src";

const POPS: Population[] = [
  { shape: "expo", mean: 5 },
  { shape: "die" },
  { shape: "bern", p: 0.2 },
  { shape: "bimodal", m1: 500, m2: 1500, sd: 150 },
];

describe("標本平均の実験", () => {
  it("1 母集団の平均・標準偏差・歪度が、取った値と合う", () => {
    for (const pop of POPS) {
      const r = createRandom(11),
        N = 200000;
      const xs = Array.from({ length: N }, () => sampleOne(r, pop));
      const m = xs.reduce((t, x) => t + x, 0) / N;
      const sd = Math.sqrt(xs.reduce((t, x) => t + (x - m) ** 2, 0) / N);
      const sk = xs.reduce((t, x) => t + ((x - m) / sd) ** 3, 0) / N;
      const th = popMoments(pop);
      expect(Math.abs(m - th.mean), pop.shape).toBeLessThan((5 * th.sd) / Math.sqrt(N));
      expect(Math.abs(sd / th.sd - 1), pop.shape).toBeLessThan(0.01);
      expect(Math.abs(sk - th.skew), pop.shape).toBeLessThan(0.08);
    }
  });
  it("2 n 人の平均の平均・標準偏差・±2×標準誤差の割合が理論に近づく", () => {
    for (const pop of POPS)
      for (const n of [1, 4, 30]) {
        const r = createRandom(29),
          K = 4000;
        const th = xbarTheory(pop, n);
        const xs = Array.from({ length: K }, () => sampleMean(r, pop, n));
        const s = summarizeMeans(xs, th.mean, th.se);
        expect(Math.abs(s.mean! - th.mean), `${pop.shape} n${n}`).toBeLessThan((5 * th.se) / Math.sqrt(K));
        expect(Math.abs(s.sd! / th.se - 1), `${pop.shape} n${n}`).toBeLessThan(0.06);
        if (n === 30) expect(Math.abs(s.within2! / K - 0.954), `${pop.shape} n${n}`).toBeLessThan(0.02);
      }
    // 歪度は1人分の歪度÷√n（右に長い待ち時間は n＝30 で 2÷√30≒0.37）
    expect(xbarTheory({ shape: "expo", mean: 5 }, 30).skew).toBeCloseTo(2 / Math.sqrt(30), 12);
  });
  it("3 同じ種なら同じ並び", () => {
    const draw = (seed: number) => {
      const r = createRandom(seed);
      return Array.from({ length: 5 }, () => sampleMean(r, POPS[0]!, 10));
    };
    expect(draw(5)).toEqual(draw(5));
    expect(draw(5)).not.toEqual(draw(6));
  });
  it("4 組の全員に同じ上乗せがあると、散らばりが縮まない。1人ずつ別々の上乗せなら √((σ²＋τ²)/n) まで縮む", () => {
    const pop = POPS[0]!,
      tau = (r: ReturnType<typeof createRandom>) => 2 * normal(r); // 混み具合：標準偏差 2分
    for (const n of [4, 64]) {
      const K = 4000;
      const c = Array.from(
        { length: K },
        (
          (r) => () =>
            sampleMean(r, pop, n, tau)
        )(createRandom(3)),
      );
      const e = Array.from(
        { length: K },
        (
          (r) => () =>
            sampleMean(r, pop, n, undefined, tau)
        )(createRandom(4)),
      );
      const sc = summarizeMeans(c, 5, 1).sd!,
        se = summarizeMeans(e, 5, 1).sd!;
      // 理論：同じ時刻 √(σ²/n＋τ²)、ばらばら √((σ²＋τ²)/n)。n＝64 では 2.10 と 0.67
      expect(Math.abs(sc / Math.sqrt(25 / n + 4) - 1), `common n${n}`).toBeLessThan(0.06);
      expect(Math.abs(se / Math.sqrt(29 / n) - 1), `each n${n}`).toBeLessThan(0.06);
      if (n === 64) expect(sc).toBeGreaterThan(Math.max(1.8, se * 1.5));
    }
  });
  it("5 範囲の外は理由を言って止まる、密度は和・積分が1", () => {
    expect(checkPopulation({ shape: "bern", p: 1 })).toMatch(/p/);
    expect(() => xbarTheory({ shape: "expo", mean: 0 }, 3)).toThrow(/範囲の外/);
    expect(() => xbarTheory({ shape: "die" }, 0)).toThrow(/n は1以上/);
    expect([1, 2, 3, 4, 5, 6].reduce((t, x) => t + popDensity({ shape: "die" }, x), 0)).toBeCloseTo(1, 12);
    const bi = POPS[3]!;
    let s = 0;
    for (let x = -500; x <= 2500; x += 1) s += popDensity(bi, x);
    expect(s).toBeCloseTo(1, 4);
  });
  it("6 μ±c×標準誤差に入る確率が、手で求めた値と、取った割合に合う", () => {
    // 手で：指数・n＝1 は P(|X−5|≦2×5)＝P(X≦15)＝1−e^{−3}。0か1（p＝0.2・n＝30）の ±2SE は買った人数 2〜10 人（二項の和）
    expect(xbarWithin({ shape: "expo", mean: 5 }, 1, 2)).toBeCloseTo(1 - Math.exp(-3), 10);
    const binom = (k: number) => {
      let c = 1;
      for (let i = 0; i < k; i++) c = (c * (30 - i)) / (i + 1);
      return c * 0.2 ** k * 0.8 ** (30 - k);
    };
    let b = 0;
    for (let k = 2; k <= 10; k++) b += binom(k);
    expect(xbarWithin({ shape: "bern", p: 0.2 }, 30, 2)).toBeCloseTo(b, 10);
    for (const pop of POPS) {
      const r = createRandom(41),
        K = 200000,
        th = xbarTheory(pop, 30);
      let hit = 0;
      for (let i = 0; i < K; i++) if (Math.abs(sampleMean(r, pop, 30) - th.mean) <= 2 * th.se + 1e-9) hit++;
      const p = xbarWithin(pop, 30, 2);
      expect(Math.abs(hit / K - p), pop.shape).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / K));
    }
  });
});
