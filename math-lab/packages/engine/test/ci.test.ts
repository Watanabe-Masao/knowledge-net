// 信頼区間の実験（信頼区間の実験室。stats2-course の issue 609）。
// 確かめる対象と想定する故障：
// 1 含む確率の理論（ciCoverage）の誤り：手で求めた値（σ 既知の正規は信頼係数そのもの、z-s は 2·F_t(1.96)−1 で n＝5 なら約 0.88、
//   割合の Wald は二項の和）と、種つきで 20 万本を作った割合（別の道）の両方と比べる（標準誤差の5倍）
// 2 区間の作り方の誤り（√n で割り忘れ・s を n で割る・t の自由度を n にする）：作った区間の半幅を、その標本から手で計算した値と比べる
// 3 偏りの反例：σ 既知の正規で偏り b があると、含む確率は Φ(z−b√n/σ)−Φ(−z−b√n/σ) で、n を増やすほど下がる
// 4 再現できない：同じ種なら同じ区間
// 5 範囲の外は理由を言って止まる
// 6 含む本数の揺れ（countBand）の誤り：範囲に入る確率を、二項の確率を別の道（掛け算を1つずつ）で足した値と比べ、mass 以上で、端を1本削ると mass を下回る（いちばん狭い）こと、
//   p が 0 に近いとき 0 本より下に出ないこと（正規の近似の故障。12-01 の指摘：380 人の反例で「約95%」が約84%）
// 7 目安の行を合わせた「どれかが外に出る」（anyOut）の誤り：独立な行の余事象を和にする・同じデータの行を 1−0.95^k にする（従属では上限にならない。
//   stats2-course の issue 659）。独立な行は、外・中の組み合わせを全部並べた確率の和（別の道）と比べる。
//   C-01（④-59）の2行は、渡辺さんが現行の行ごとの確率から別に計算した値（100 組で約 5.59%、1,000 組で約 7.93%。2026-12-02）と比べる
// 検出の確かめ（2026-12-01）：s を n で割る・t の自由度を n にする・Wald の √ を外すと 1 か 2 が、偏りの b√n/σ を bn/σ にすると 3 が落ちることを見た
import { describe, expect, it } from "vitest";
import {
  checkCiSpec,
  anyOut,
  countBand,
  rNullTail,
  ciCoverage,
  ciPoint,
  ciWidth,
  createRandom,
  makeInterval,
  normal,
  tQuantile,
  type CiSpec,
} from "../src";

const NORM = { shape: "normal", mean: 3000, sd: 800 } as const;
const EXPO = { shape: "expo", mean: 5 } as const;
const BUY = { shape: "bern", p: 0.2 } as const;

const share = (sp: CiSpec, seed: number, K = 200000) => {
  const r = createRandom(seed);
  let hit = 0;
  for (let i = 0; i < K; i++) if (makeInterval(r, sp).covers) hit++;
  return hit / K;
};

describe("信頼区間の実験", () => {
  it("1 含む確率の理論が、手で求めた値と、作った区間の割合に合う", { timeout: 60000 }, () => {
    const cases: [CiSpec, number | undefined][] = [
      [{ pop: NORM, n: 25, level: 0.95, method: "z-known" }, 0.95],
      [{ pop: NORM, n: 25, level: 0.99, method: "z-known" }, 0.99],
      [{ pop: NORM, n: 5, level: 0.95, method: "t" }, 0.95],
      [{ pop: NORM, n: 5, level: 0.95, method: "z-s" }, undefined],
      [{ pop: EXPO, n: 10, level: 0.95, method: "z-known" }, undefined],
      [{ pop: BUY, n: 30, level: 0.95, method: "wald" }, undefined],
      [{ pop: { shape: "bern", p: 0.02 }, n: 30, level: 0.95, method: "wald" }, undefined],
    ];
    for (const [sp, hand] of cases) {
      const p = ciCoverage(sp)!;
      if (hand !== undefined) expect(p, sp.method).toBeCloseTo(hand, 6); // 正規分布の点は 1e-7 ほどの誤差で求める
      const got = share(sp, 7);
      expect(Math.abs(got - p), `${sp.pop.shape} ${sp.method} n${sp.n}`).toBeLessThan(
        5 * Math.sqrt((p * (1 - p)) / 200000),
      );
    }
    // 手で：n＝5 で s と 1.96 のまま作ると、含む確率は約 0.88（教材の信頼係数の反例と同じ）
    expect(ciCoverage({ pop: NORM, n: 5, level: 0.95, method: "z-s" })!).toBeCloseTo(0.878, 2);
    // 割合の Wald（p＝0.02・n＝30）は名目 95% に届かない（0.6 より小さい）
    expect(ciCoverage({ pop: { shape: "bern", p: 0.02 }, n: 30, level: 0.95, method: "wald" })!).toBeLessThan(0.6);
  });
  it("2 1本の区間の半幅が、その標本から手で計算した値と同じ", () => {
    for (const method of ["z-known", "z-s", "t"] as const) {
      const sp: CiSpec = { pop: NORM, n: 8, level: 0.95, method };
      const iv = makeInterval(createRandom(11), sp);
      // 同じ種で同じ 8 個を取り直し、手で平均と s（n−1 で割る）を出す
      const r = createRandom(11);
      const xs = Array.from({ length: 8 }, () => 3000 + 800 * normal(r));
      const m = xs.reduce((a, b) => a + b, 0) / 8;
      const s = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / 7);
      const pt = method === "t" ? tQuantile(0.975, 7) : 1.959964;
      const want = ((method === "z-known" ? 800 : s) * pt) / Math.sqrt(8);
      expect(iv.center, method).toBeCloseTo(m, 9);
      expect(iv.half / want, method).toBeCloseTo(1, 5);
    }
    // 割合の Wald：p̂±1.96√(p̂(1−p̂)/n)
    const iv = makeInterval(createRandom(2), { pop: BUY, n: 50, level: 0.95, method: "wald" });
    expect(iv.half / (1.959964 * Math.sqrt((iv.center * (1 - iv.center)) / 50))).toBeCloseTo(1, 5);
    // 幅の理論：σ 既知の 95% は 2×1.96×σ/√n。n を4倍にすると半分
    const w = (n: number) => ciWidth({ pop: NORM, n, level: 0.95, method: "z-known" })!;
    expect(w(100) / w(25)).toBeCloseTo(0.5, 12);
    expect(
      ciPoint({ level: 0.99, method: "z-known", n: 9 }) / ciPoint({ level: 0.95, method: "z-known", n: 9 }),
    ).toBeCloseTo(1.314, 3);
  });
  it("3 偏った取り方では、n を増やすほど含む確率が下がる", () => {
    const cov = (n: number) => ciCoverage({ pop: NORM, n, level: 0.95, method: "z-known", bias: 200 })!;
    expect(cov(10)).toBeGreaterThan(cov(40));
    expect(cov(40)).toBeGreaterThan(cov(160));
    expect(cov(160)).toBeLessThan(0.5);
    const got = share({ pop: NORM, n: 40, level: 0.95, method: "z-known", bias: 200 }, 3);
    expect(Math.abs(got - cov(40))).toBeLessThan(5 * Math.sqrt((cov(40) * (1 - cov(40))) / 200000));
  });
  it("4 同じ種なら同じ区間", () => {
    const sp: CiSpec = { pop: EXPO, n: 10, level: 0.95, method: "t" };
    const a = makeInterval(createRandom(5), sp),
      b = makeInterval(createRandom(5), sp),
      c = makeInterval(createRandom(6), sp);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });
  it("5 範囲の外は理由を言って止まる", () => {
    expect(checkCiSpec({ pop: NORM, n: 1, level: 0.95, method: "t" })).toMatch(/n は2以上/);
    expect(checkCiSpec({ pop: NORM, n: 5, level: 1, method: "t" })).toMatch(/信頼係数/);
    expect(checkCiSpec({ pop: NORM, n: 5, level: 0.95, method: "wald" })).toMatch(/割合/);
    expect(() => makeInterval(createRandom(1), { pop: BUY, n: 5, level: 0.95, method: "t" })).toThrow(/範囲の外/);
  });
  it("6 含む本数の揺れは、二項の確率で範囲に入る確率が mass 以上のいちばん狭い範囲", () => {
    // 二項の確率を、掛け算で1つずつ作る（countBand は対数の足し算。同じ誤りを共有しない）
    // p が大きいときは 1−p で作って逆に並べる（(1−p)^k が 0 にあふれないように）
    const pmf = (k: number, p: number): number[] => {
      if (p > 0.5) return pmf(k, 1 - p).reverse();
      const out = [Math.pow(1 - p, k)];
      for (let j = 1; j <= k; j++) out.push((out[j - 1]! * (k - j + 1) * p) / (j * (1 - p)));
      return out;
    };
    const sum = (a: number[], lo: number, hi: number) => a.slice(lo, hi + 1).reduce((x, y) => x + y, 0);
    for (const [k, p] of [
      [100, 0.95],
      [100, 0.0018],
      [100, 0.115],
      [1000, 0.95],
      [40, 0.5],
      [100, 0.99],
    ] as const) {
      const b = countBand(k, p);
      const f = pmf(k, p);
      expect(b.lo).toBeGreaterThanOrEqual(0);
      expect(b.hi).toBeLessThanOrEqual(k);
      expect(b.prob).toBeCloseTo(sum(f, b.lo, b.hi), 10);
      expect(b.prob).toBeGreaterThanOrEqual(0.95);
      // 端を1本削ると 0.95 を下回る（範囲がいちばん狭い）
      if (b.hi > b.lo) {
        expect(sum(f, b.lo + 1, b.hi)).toBeLessThan(0.95);
        expect(sum(f, b.lo, b.hi - 1)).toBeLessThan(0.95);
      }
    }
    // 偏った取り方の 380 人（含む確率 0.18%）を 100 本：0〜1 本で、入る確率は約 98.6%（正規の近似なら 0 本だけで約 84%）
    const p380 = ciCoverage({ pop: NORM, n: 380, level: 0.95, method: "z-known", bias: 200 })!;
    expect(countBand(100, p380)).toMatchObject({ lo: 0, hi: 1 });
    expect(() => countBand(0, 0.5)).toThrow(/本数/);
  });
});

describe("目安の行を合わせた、どれかが外に出る確率（anyOut）", () => {
  it("独立な行は、外・中の組み合わせを全部並べて足した確率と同じ。同じデータの行は和で抑え、1 を超えない", () => {
    const out = [0.05, 0.02, 0.1, 0.03];
    let allIn = 0;
    for (let m = 0; m < 1 << out.length; m++) {
      let p = 1;
      out.forEach((q, i) => (p *= m & (1 << i) ? q : 1 - q));
      if (m === 0) allIn = p;
    }
    expect(anyOut(out, false)).toBeCloseTo(1 - allIn, 12);
    expect(anyOut(out, true)).toBeCloseTo(0.2, 12);
    expect(anyOut([0.6, 0.7], true)).toBe(1);
    // 和は、どんな従属でも独立の値以上（上限であること）
    expect(anyOut(out, true)).toBeGreaterThanOrEqual(anyOut(out, false));
    expect(() => anyOut([1.2], true)).toThrow(/0〜1/);
  });
  it("C-01 の2行（10 点・30 点、|r|≧0.5 の組の数）：100 組で約 5.59%、1,000 組で約 7.93%", () => {
    const ps = [rNullTail(10, 0.5), rNullTail(30, 0.5)];
    const at = (H: number) =>
      anyOut(
        ps.map((p) => 1 - countBand(H, p).prob),
        false,
      );
    expect(at(100)).toBeCloseTo(0.0559, 3);
    expect(at(1000)).toBeCloseTo(0.0793, 3);
  });
});
