// 散布図の実験（相関・回帰の実験室。stats2-course の issue 609）のテスト。
// 確かめる対象と想定する故障：
// 1 最小二乗と相関係数の計算の取り違え（S_xy・S_xx の取り違え、割る数の食い違い）→ どの組でも b＝r·s_y/s_x（④-37）と R²＝r²（④-15）がちょうど成り立つ
// 2 ④-59 の P(|r|≧c) と密度の誤り（自由度・変換の取り違え）→ t 分布から出した値を、独立な正規の組を起こした割合（5 標準誤差）と、密度の数値積分と比べる
// 3 A-01 の r の中央値（非心ベータ）と、σ を2倍にした同じ乱数の組の性質（r は必ず下がる・b−β はちょうど2倍）→ 起こした中央値と比べ、組ごとに確かめる
// 4 D-01：気温をそろえた中の相関が 0 のまわり・全体の相関は正 → 起こした組の平均
// 5 E-01：曲がった平均での x＝10 の見込みのずれ（射影）→ 起こした ŷ(10) の平均と比べ、曲がり 0 ならずれ 0
// 6 F-01：傾きの標準偏差 σ/√S_xx → 起こした b の標準偏差と比べ、幅を2倍で 1/2・同じ範囲に点を2倍で約 0.74 倍
// 7 範囲の外は理由を言って止まる
// 8 偏相関（withinR）を ④-49 の形で出し、z に直線を当てはめた残差どうしの相関とどの組でも等しい。本当の偏相関が 0 のときの分布（t(n−3)）と起こした割合が合う
// 9 揺れの目安（medianBand・sdBand・fitSdAt）：何度も作った中央値・標準偏差・見込みが、範囲に約 95% 入る（正規の近似を使わない計算の取り違えを見つける）
import { describe, expect, it } from "vitest";
import {
  checkScatter,
  createRandom,
  fitLine,
  fitMeanAt,
  meanY,
  rMedian,
  rNullDensity,
  rNullTail,
  scatterSet,
  slopeSd,
  withinR,
  fitSdAt,
  medianBand,
  normalCdf,
  normal,
  partialNullCdf,
  sdBand,
  type ScatterSpec,
} from "../src";

type Line = Extract<ScatterSpec, { kind: "line" }>;
const A01: Line = { kind: "line", n: 10, xmin: 0, xmax: 10, alpha: 0, beta: 1, sigma: 1.5 };
const median = (xs: number[]) => {
  const t = [...xs].sort((a, b) => a - b);
  return t.length % 2 ? t[(t.length - 1) / 2]! : (t[t.length / 2 - 1]! + t[t.length / 2]!) / 2;
};

describe("散布図の実験", () => {
  it("1 どの組でも b＝r·s_y/s_x、R²＝r²", () => {
    const r = createRandom(1);
    for (let k = 0; k < 50; k++) {
      const set = scatterSet(r, { ...A01, sigma: 3, curve: k % 2 ? 0.3 : 0, xc: 0 });
      const f = fitLine(set.x, set.y);
      expect(f.b).toBeCloseTo((f.r * f.sy) / f.sx, 10);
      expect(f.r2).toBeCloseTo(f.r * f.r, 10);
    }
  });

  it("2 ④-59：独立な正規の組の P(|r|≧0.5) は n＝10 で 14.1%、n＝30 で 0.49%。起こした割合と密度の積分が合う", () => {
    expect(rNullTail(10, 0.5)).toBeCloseTo(0.1411, 4);
    expect(rNullTail(30, 0.5)).toBeCloseTo(0.0049, 4);
    // 密度の積分（台形）が 1、0.5〜1 の積分の2倍が rNullTail
    for (const n of [5, 10, 30]) {
      const N = 20000;
      let tot = 0,
        tail = 0;
      for (let i = 0; i < N; i++) {
        const a = -1 + (2 * i) / N,
          b = -1 + (2 * (i + 1)) / N;
        const v = ((rNullDensity(n, a) + rNullDensity(n, b)) / 2) * (b - a);
        tot += v;
        if (a >= 0.5) tail += v;
      }
      expect(tot).toBeCloseTo(1, 3);
      expect(2 * tail).toBeCloseTo(rNullTail(n, 0.5), 3);
    }
    const r = createRandom(2);
    const H = 20000;
    let hit = 0;
    for (let k = 0; k < H; k++) {
      const s = scatterSet(r, { kind: "indep", n: 10 });
      if (Math.abs(fitLine(s.x, s.y).r) >= 0.5) hit++;
    }
    const p = rNullTail(10, 0.5);
    expect(Math.abs(hit / H - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / H));
  });

  it("3 A-01：r の中央値（σ＝1.5 で約 0.93、σ＝3 で約 0.78）。同じ乱数で σ を2倍にすると、組ごとに r は下がり b−β はちょうど2倍", () => {
    const m1 = rMedian(A01).median,
      m2 = rMedian({ ...A01, sigma: 3 }).median;
    expect(m1).toBeGreaterThan(0.9);
    expect(m2).toBeGreaterThan(0.74);
    expect(m2).toBeLessThan(0.82);
    const r = createRandom(3);
    const rs1: number[] = [],
      rs2: number[] = [];
    for (let k = 0; k < 4000; k++) {
      const set = scatterSet(r, A01);
      const y2 = set.x.map((v, i) => meanY(A01, v) + 3 * set.eps![i]!);
      const f1 = fitLine(set.x, set.y),
        f2 = fitLine(set.x, y2);
      rs1.push(f1.r);
      rs2.push(f2.r);
      expect(f2.r).toBeLessThan(f1.r);
      expect(f2.b - 1).toBeCloseTo(2 * (f1.b - 1), 10);
    }
    // 中央値の標準誤差の目安（√(π/2)·σ_r/√N）の5倍で見る
    expect(Math.abs(median(rs1) - m1)).toBeLessThan(0.01);
    expect(Math.abs(median(rs2) - m2)).toBeLessThan(0.02);
  });

  it("4 D-01：全体の r は正、気温をそろえた中の r は 0 のまわり", () => {
    const spec: ScatterSpec = {
      kind: "confound",
      levels: [20, 25, 30],
      m: 10,
      ax: 0,
      cx: 2,
      sx: 4,
      ay: 0,
      cy: 1,
      sy: 2,
    };
    const r = createRandom(4);
    let all = 0,
      within = 0;
    const K = 2000;
    for (let k = 0; k < K; k++) {
      const s = scatterSet(r, spec);
      all += fitLine(s.x, s.y).r;
      within += withinR(s);
    }
    expect(all / K).toBeGreaterThan(0.3);
    expect(Math.abs(within / K)).toBeLessThan(0.02);
  });

  it("5 E-01：曲がった平均では x＝10 の見込みが本当の平均より低いまま（多くの組の平均）。曲がり 0 ならずれない", () => {
    const curved: Line = { ...A01, sigma: 2, curve: 0.3, xc: 0 };
    const gap = fitMeanAt(curved, 10) - meanY(curved, 10);
    expect(gap).toBeLessThan(-1);
    const r = createRandom(5);
    let s = 0;
    const K = 4000;
    for (let k = 0; k < K; k++) {
      const set = scatterSet(r, curved);
      const f = fitLine(set.x, set.y);
      s += f.a + f.b * 10;
    }
    expect(Math.abs(s / K - fitMeanAt(curved, 10))).toBeLessThan(0.1);
    expect(fitMeanAt(A01, 10)).toBeCloseTo(meanY(A01, 10), 10);
    // n を増やしても縮まない
    expect(fitMeanAt({ ...curved, n: 40 }, 10) - meanY(curved, 10)).toBeLessThan(-1);
  });

  it("6 F-01：傾きの標準偏差 σ/√S_xx。幅を2倍で 1/2、同じ範囲に点を2倍で約 0.74 倍。起こした b の標準偏差と合う", () => {
    const base = slopeSd({ ...A01, sigma: 3 });
    expect(slopeSd({ ...A01, sigma: 3, xmax: 20 }) / base).toBeCloseTo(0.5, 10);
    // 同じ範囲に点を2倍置くと、点の間が詰まるので S_xx は2倍より少し小さく（10→20 点で 1.81 倍）、揺れは約 0.74 倍（1/√2 より少し大きい）
    const n2 = slopeSd({ ...A01, sigma: 3, n: 20 }) / base;
    expect(n2).toBeCloseTo(Math.sqrt((10 * 11) / 9 / ((20 * 21) / 19)), 10);
    const r = createRandom(6);
    const bs: number[] = [];
    for (let k = 0; k < 4000; k++) {
      const s = scatterSet(r, { ...A01, sigma: 3 });
      bs.push(fitLine(s.x, s.y).b);
    }
    const m = bs.reduce((a, v) => a + v, 0) / bs.length;
    const sd = Math.sqrt(bs.reduce((a, v) => a + (v - m) ** 2, 0) / (bs.length - 1));
    expect(Math.abs(sd - base) / base).toBeLessThan(5 * Math.sqrt(1 / (2 * 3999)));
  });

  it("7 範囲の外は理由を言って止まる", () => {
    expect(checkScatter({ ...A01, n: 2 })).toMatch(/3以上/);
    expect(checkScatter({ ...A01, sigma: 0 })).toMatch(/σ/);
    expect(() => scatterSet(createRandom(1), { kind: "indep", n: 2 })).toThrow(/範囲の外/);
  });

  it("8 偏相関：④-49 の形と残差どうしの相関が等しい。本当の偏相関 0 のとき P(|r|≧0.4) は t(n−3) から", () => {
    const spec: ScatterSpec = {
      kind: "confound",
      levels: [20, 25, 30],
      m: 10,
      ax: 0,
      cx: 2,
      sx: 4,
      ay: 0,
      cy: 1,
      sy: 2,
    };
    const r = createRandom(8);
    let hit = 0;
    const K = 6000;
    for (let k = 0; k < K; k++) {
      const set = scatterSet(r, spec);
      const fx = fitLine(set.z!, set.x),
        fy = fitLine(set.z!, set.y);
      const ex = set.x.map((v, i) => v - fx.a - fx.b * set.z![i]!),
        ey = set.y.map((v, i) => v - fy.a - fy.b * set.z![i]!);
      const w = withinR(set);
      if (k < 30) expect(w).toBeCloseTo(fitLine(ex, ey).r, 10);
      if (Math.abs(w) >= 0.4) hit++;
    }
    const p = 2 * (1 - partialNullCdf(30, 0.4));
    expect(Math.abs(hit / K - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / K));
  });

  it("9 揺れの目安：中央値・標準偏差・見込みの平均が、何度作っても約 95% 範囲に入る", () => {
    const r = createRandom(9);
    const H = 200,
      R = 600;
    const [mlo, mhi] = medianBand(H, normalCdf, -3, 3);
    const [slo, shi] = sdBand(H, 1);
    let inMed = 0,
      inSd = 0;
    for (let k = 0; k < R; k++) {
      const xs = Array.from({ length: H }, () => normal(r));
      const m = median(xs);
      const mean = xs.reduce((a, v) => a + v, 0) / H;
      const sd = Math.sqrt(xs.reduce((a, v) => a + (v - mean) ** 2, 0) / (H - 1));
      if (m >= mlo && m <= mhi) inMed++;
      if (sd >= slo && sd <= shi) inSd++;
    }
    const se = Math.sqrt((0.95 * 0.05) / R);
    expect(Math.abs(inMed / R - 0.95)).toBeLessThan(5 * se);
    expect(Math.abs(inSd / R - 0.95)).toBeLessThan(5 * se);
    // 見込みの標準偏差
    const spec = { ...A01, sigma: 2 };
    const ys: number[] = [];
    for (let k = 0; k < 4000; k++) {
      const set = scatterSet(r, spec);
      const f = fitLine(set.x, set.y);
      ys.push(f.a + f.b * 10);
    }
    const m = ys.reduce((a, v) => a + v, 0) / ys.length;
    const sd = Math.sqrt(ys.reduce((a, v) => a + (v - m) ** 2, 0) / (ys.length - 1));
    expect(Math.abs(sd / fitSdAt(spec, 10) - 1)).toBeLessThan(5 * Math.sqrt(1 / (2 * 3999)));
  });
});
