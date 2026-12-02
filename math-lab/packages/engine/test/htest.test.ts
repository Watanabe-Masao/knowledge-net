// 仮説検定の実験（htest.ts。仮説検定の実験室。stats2-course の issue 609）。
// 確かめる対象と想定する故障：
// 1 棄却の確率（rejectProbAt）の誤り（片側の裾だけ足す・√n を掛け忘れる・z_{α/2} を z_α にする・ロットの分散の取り違え）：
//   python の math.erf で別に計算した値（2026-12-02）と比べる。値は設計の案の数（B-01・B-02・C-01・D-01・E-01・F-01）
// 2 起こした検定が理論とずれる（標準誤差で割り忘れる・ロットのずれを袋ごとに引く・項目ごとに機械を引き直す）：
//   種つきで何万回も起こした棄却の割合を、理論と標準誤差の5倍で比べる
// 3 反例のロットが「独立」以外も崩す：1袋の重さの分布（平均・分散）が N(mu, σ²) のままか
// 4 H₀ のもとの p 値が一様でない（片側の p 値・2 を掛け忘れる）：p≦0.05・p≦0.5 の割合
// 5 要る標本の大きさ（nForPower）の誤り：近似の式だけで切り上げると、正確な検出力で1つ大きすぎる・足りないことがある
// 6 再現できない・範囲の外で止まらない
// 検出の確かめ（2026-12-02）：反対側の裾を落とす・ロットの k を 1 にする・p 値の 2 を外すと、1 か 4 が落ちることを見た
import { describe, expect, it } from "vitest";
import {
  anyRejectProb,
  checkTest,
  createRandom,
  falseShareAmongRejected,
  nForPower,
  rejectProb,
  rejectProbAt,
  testOnce,
  type TestSpec,
} from "../src";

const BAG: TestSpec = { mu0: 500, mu: 500, sigma: 4, n: 16, alpha: 0.05 };

const rate = (s: TestSpec, R: number, seed: number) => {
  const rng = createRandom(seed);
  let hit = 0,
    any = 0;
  for (let r = 0; r < R; r++) {
    const t = testOnce(rng, s);
    hit += t.filter((x) => x.reject).length;
    if (t.some((x) => x.reject)) any++;
  }
  return { one: hit / (R * (s.tests ?? 1)), any: any / R };
};
const within = (got: number, p: number, R: number) =>
  expect(Math.abs(got - p)).toBeLessThan(5 * Math.sqrt((p * (1 - p)) / R));

describe("仮説検定の実験（htest）", () => {
  it("1 棄却の確率は、別に計算した値（math.erf）と同じ", () => {
    expect(rejectProbAt(BAG, 500)).toBeCloseTo(0.05, 6);
    expect(rejectProbAt({ ...BAG, n: 10 }, 502)).toBeCloseTo(0.352608, 5);
    expect(rejectProbAt({ ...BAG, n: 40 }, 502)).toBeCloseTo(0.885379, 5);
    expect(1 - rejectProbAt(BAG, 502)).toBeCloseTo(0.483995, 5);
    expect(1 - rejectProbAt({ ...BAG, alpha: 0.01 }, 502)).toBeCloseTo(0.717632, 5);
    expect(falseShareAmongRejected({ ...BAG, mu: 502, mix: 0.1 })).toBeCloseTo(0.465836, 5);
    expect(anyRejectProb({ ...BAG, tests: 20 })).toBeCloseTo(0.641514, 5);
    expect(anyRejectProb({ ...BAG, tests: 20, adjust: true })).toBeCloseTo(0.04883, 5);
    expect(rejectProb({ ...BAG, n: 4, lotSd: 2 })).toBeCloseTo(0.138448, 5);
    expect(rejectProb({ ...BAG, n: 16, lotSd: 2 })).toBeCloseTo(0.368497, 5);
    expect(rejectProb({ ...BAG, n: 64, lotSd: 2 })).toBeCloseTo(0.632013, 5);
  });

  it("2 起こした検定の棄却の割合は、理論に近い（標準誤差の5倍）", () => {
    const R = 20000;
    const cases: TestSpec[] = [
      BAG,
      { ...BAG, mu: 502, n: 10 },
      { ...BAG, mu: 502, alpha: 0.01 },
      { ...BAG, n: 16, lotSd: 2 },
      { ...BAG, mu: 502, mix: 0.1 },
    ];
    cases.forEach((s, i) => within(rate(s, R, 11 + i).one, rejectProb(s), R));
    // 多重：1回に 20 項目。どれか1つでも棄却される割合
    const m: TestSpec = { ...BAG, tests: 20 };
    within(rate(m, 5000, 31).any, anyRejectProb(m), 5000);
    // 機械のずれは回ごとに1回だけ引く：棄却された回のうち、ずれていない回の割合
    const mx: TestSpec = { ...BAG, mu: 502, mix: 0.1 };
    const rng = createRandom(41);
    let rej = 0,
      fal = 0;
    for (let r = 0; r < 40000; r++) {
      const t = testOnce(rng, mx)[0]!;
      if (t.reject) {
        rej++;
        if (!t.shifted) fal++;
      }
    }
    const f = falseShareAmongRejected(mx);
    expect(Math.abs(fal / rej - f)).toBeLessThan(5 * Math.sqrt((f * (1 - f)) / rej));
  });

  it("3 反例のロットは独立だけを崩す：1袋の重さの平均と分散は 500・16 のまま", () => {
    // 1袋ずつの値を取り出すため、n＝1 の検定の X̄（＝1袋の重さ）を集める。ロットは回ごとに引き直す
    const rng = createRandom(5);
    const xs = Array.from({ length: 40000 }, () => testOnce(rng, { ...BAG, n: 1, lotSd: 2 })[0]!.xbar);
    const m = xs.reduce((a, x) => a + x, 0) / xs.length;
    const v = xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);
    expect(Math.abs(m - 500)).toBeLessThan((5 * 4) / Math.sqrt(xs.length));
    expect(Math.abs(v - 16)).toBeLessThan(5 * 16 * Math.sqrt(2 / xs.length));
    // n＝1 ならロットを共有する相手がいないので、棄却はちょうど α
    expect(rejectProb({ ...BAG, n: 1, lotSd: 2 })).toBeCloseTo(0.05, 6);
  });

  it("4 H₀ が正しいとき、p 値は一様（p≦0.05 は 5%、p≦0.5 は 50%）", () => {
    const rng = createRandom(7);
    const R = 20000;
    const ps = Array.from({ length: R }, () => testOnce(rng, BAG)[0]!.p);
    within(ps.filter((p) => p <= 0.05).length / R, 0.05, R);
    within(ps.filter((p) => p <= 0.5).length / R, 0.5, R);
    // p≦α と棄却は同じ（CLM-22）
    const rng2 = createRandom(8);
    for (let r = 0; r < 2000; r++) {
      const t = testOnce(rng2, { ...BAG, mu: 501 })[0]!;
      expect(t.reject).toBe(t.p < 0.05);
    }
  });

  it("5 2 g を 80% で見つけるのに要る袋の数は 32（31 では足りない）", () => {
    expect(nForPower(2, 4, 0.05, 0.8)).toBe(32);
    expect(rejectProbAt({ ...BAG, n: 31 }, 502)).toBeLessThan(0.8);
    expect(rejectProbAt({ ...BAG, n: 32 }, 502)).toBeGreaterThanOrEqual(0.8);
  });

  it("6 同じ種なら同じ結果。範囲の外は理由を言って止まる", () => {
    const a = testOnce(createRandom(9), { ...BAG, tests: 3 });
    const b = testOnce(createRandom(9), { ...BAG, tests: 3 });
    expect(a).toEqual(b);
    expect(checkTest({ ...BAG, n: 0 })).toMatch(/n/);
    expect(checkTest({ ...BAG, alpha: 1 })).toMatch(/α/);
    expect(checkTest({ ...BAG, lotSd: 4 })).toMatch(/ロット/);
    expect(() => testOnce(createRandom(1), { ...BAG, sigma: 0 })).toThrow(/σ/);
  });
});
