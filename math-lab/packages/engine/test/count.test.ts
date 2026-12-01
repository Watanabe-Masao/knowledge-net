// 件数の実験（ポアソン分布の実験室。stats2-course の issue 609）のテスト。
// 確かめる対象と想定する故障：
// 1 理論の確率（二項・区切りの DP・混合）と、平均・分散の式が食い違う（DP の遷移・式の取り違え）→ 確率から平均・分散を数え直して比べる（別の道）
// 2 区切りを細かくしてもポアソン分布に近づかない（q の取り違え）→ lab の poissonPmf（別の実装）との差が小さくなる
// 3 起こした件数が理論とずれる（続きやすい起き方の遷移で、起きる確率が λ/n から外れる・割合の時刻の取り違え）→ 種つきで何千時間起こし、平均・分散が標準誤差の5倍以内
// 4 反例の数（E-01・E-02 は平均3・分散約7）がずれる
// 5 範囲の外は理由を言って止まる
// 6 つながる起き方（excite）の確率の DP と、起こした件数がずれる（状態の進め方・前の1時間を回す所の取り違え）→ 種つきで何千時間起こした平均・分散と比べる
import { describe, expect, it } from "vitest";
import {
  aheadProb,
  checkCount,
  countHour,
  countMoments,
  countMomentsAt,
  countPmf,
  createRandom,
  poissonPmf,
  type CountProc,
} from "../src";

const SCHED: CountProc = { kind: "schedule", rates: [5, 5, 5, 5, 5, 1, 1, 1, 1, 1], n: 3600 };
const STREAK: CountProc = { kind: "streak", lam: 3, n: 3600, carry: 0.4 };
const EXCITE: CountProc = { kind: "excite", lo: 1.3, hi: 12, m: 50, n: 600 };
const SLOTS: CountProc = { kind: "slots", lam: 3, n: 60 };

const momentsOf = (pmf: number[]) => {
  const m = pmf.reduce((a, x, k) => a + k * x, 0);
  return {
    total: pmf.reduce((a, x) => a + x, 0),
    mean: m,
    variance: pmf.reduce((a, x, k) => a + k * k * x, 0) - m * m,
  };
};

describe("件数の実験", () => {
  it("1 理論の確率から数え直した平均・分散が、式と一致する", () => {
    for (const p of [SLOTS, SCHED, STREAK, { kind: "slots", lam: 0.8, n: 10 } as CountProc]) {
      const got = momentsOf(countPmf(p, 60));
      const th = countMoments(p);
      expect(got.total).toBeCloseTo(1, 9);
      expect(got.mean).toBeCloseTo(th.mean, 6);
      expect(got.variance).toBeCloseTo(th.variance, 5);
    }
  });

  it("2 区切りを細かくすると、ポアソン分布に近づく", () => {
    const tv = (n: number) => {
      const a = countPmf({ kind: "slots", lam: 3, n }, 40),
        b = poissonPmf(3, 40);
      return a.reduce((s, x, k) => s + Math.abs(x - b[k]!), 0) / 2;
    };
    expect(tv(10)).toBeGreaterThan(0.05);
    expect(tv(60)).toBeLessThan(0.02);
    expect(tv(3600)).toBeLessThan(0.001);
    // 0 件の確率 (1−3/n)ⁿ → e⁻³（A-02 の予測：100 時間あたり 2.8 → 4.6 → 5.0 時間）
    expect(countPmf({ kind: "slots", lam: 3, n: 10 }, 0)[0]).toBeCloseTo(0.7 ** 10, 12);
    expect(countPmf({ kind: "slots", lam: 3, n: 3600 }, 0)[0]).toBeCloseTo(Math.exp(-3), 3);
  });

  it("3 起こした件数の平均・分散は、理論から標準誤差の5倍以内", () => {
    for (const p of [SCHED, STREAK]) {
      const r = createRandom(7);
      const H = 3000;
      const xs = Array.from({ length: H }, (_, h) => countHour(r, p, h));
      const m = xs.reduce((a, x) => a + x, 0) / H;
      const v = xs.reduce((a, x) => a + (x - m) ** 2, 0) / (H - 1);
      const th = countMoments(p);
      expect(Math.abs(m - th.mean)).toBeLessThan(5 * Math.sqrt(th.variance / H));
      // 分散の標準誤差の目安：√(2/(H−1))×分散（裾が重い分の余裕を見て5倍）
      expect(Math.abs(v - th.variance)).toBeLessThan(5 * Math.sqrt(2 / (H - 1)) * th.variance * 1.5);
    }
    // 同じ種なら同じ
    const a = Array.from({ length: 20 }, (_, h) => countHour(createRandom(3), STREAK, h));
    const b = Array.from({ length: 20 }, (_, h) => countHour(createRandom(3), STREAK, h));
    expect(a).toEqual(b);
  });

  it("4 反例の数：E-01（時刻で割合が変わる）と E-02（続きやすい）は平均3・分散約7。時間帯で分けると E-01 だけ平均≒分散に戻る", () => {
    expect(countMoments(SCHED).mean).toBeCloseTo(3, 9);
    expect(countMoments(SCHED).variance).toBeCloseTo(7, 1);
    expect(countMoments(STREAK).mean).toBeCloseTo(3, 9);
    expect(countMoments(STREAK).variance).toBeCloseTo(7, 1);
    // 昼（5件/時）の時間だけ：分散≒平均
    const noon = countMomentsAt(SCHED, 0);
    expect(noon.variance / noon.mean).toBeCloseTo(1, 2);
    // 続きやすい起き方は、どの時間を取り出しても分散は平均の約 2.33 倍
    const one = countMomentsAt(STREAK, 0);
    expect(one.variance / one.mean).toBeCloseTo(1.4 / 0.6, 1);
  });

  it("5 範囲の外は理由を言って止まる", () => {
    expect(checkCount({ kind: "slots", lam: 3, n: 2 })).toMatch(/区切り/);
    expect(checkCount({ kind: "streak", lam: 3, n: 60, carry: 1 })).toMatch(/carry/);
    expect(checkCount({ kind: "schedule", rates: [], n: 60 })).toMatch(/1つもない/);
    expect(() => countPmf({ kind: "slots", lam: 0, n: 60 }, 5)).toThrow(/0より大きい/);
  });

  it("6 つながる起き方（E-02）：1時間の平均は約3・分散は平均の約3倍で、確率の DP と起こした数が合う", () => {
    const pm = countPmf(EXCITE, 80);
    expect(pm.reduce((a, x) => a + x, 0)).toBeCloseTo(1, 6);
    const th = countMoments(EXCITE);
    expect(th.mean).toBeGreaterThan(2.9);
    expect(th.mean).toBeLessThan(3.1);
    expect(th.variance / th.mean).toBeGreaterThan(2.5);
    const r = createRandom(11);
    const H = 3000;
    const xs = Array.from({ length: H }, (_, h) => countHour(r, EXCITE, h));
    const m = xs.reduce((a, x) => a + x, 0) / H;
    const v = xs.reduce((a, x) => a + (x - m) ** 2, 0) / (H - 1);
    expect(Math.abs(m - th.mean)).toBeLessThan(5 * Math.sqrt(th.variance / H));
    expect(Math.abs(v - th.variance)).toBeLessThan(5 * Math.sqrt(2 / (H - 1)) * th.variance * 1.5);
    expect(checkCount({ ...EXCITE, m: 600 } as CountProc)).toMatch(/m/);
  });

  it("7 いちばん高い棒がずれる確率（aheadProb）：小さい H で多項分布を数え上げた値と同じ", () => {
    // 別の道：H 回の (Np, Nq, その他) を全部数え上げる
    const brute = (H: number, p: number, q: number) => {
      const f = (n: number): number => (n <= 1 ? 1 : n * f(n - 1));
      let t = 0;
      for (let a = 0; a <= H; a++)
        for (let b = 0; b + a <= H; b++)
          if (b >= a) t += (f(H) / (f(a) * f(b) * f(H - a - b))) * p ** a * q ** b * (1 - p - q) ** (H - a - b);
      return t;
    };
    for (const [H, p, q] of [
      [10, 0.257, 0.214],
      [15, 0.3, 0.3],
      [12, 0.5, 0.1],
    ] as const)
      expect(aheadProb(H, p, q)!).toBeCloseTo(brute(H, p, q), 10);
    // A-01：λ＝2.5 で 1000 時間なら、3 件の棒が 2 件以上になる確率は約 2〜3%
    const pm = countPmf({ kind: "slots", lam: 2.5, n: 3600 }, 4);
    const a = aheadProb(1000, pm[2]!, pm[3]!)!;
    expect(a).toBeGreaterThan(0.01);
    expect(a).toBeLessThan(0.05);
    expect(aheadProb(5000, 0.2, 0.2)).toBeUndefined();
  });
});
