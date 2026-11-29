// 標本平均の実験（中心極限定理の実験室。stats2-course の issue 609。渡辺さん 2026-11-30）：
// 母集団（4つの形）から n 人分を種つきで取り、その平均（1組の x̄）を何組も並べる。画面を持たない純粋関数。
// 母集団の形：右に長い（指数。待ち時間）・平ら（さいころの目）・0か1（買ったか）・二山（2つの売場の客。2つの正規の半々の混合）
import { normal, type Random } from "./random";

export type Population =
  | { shape: "expo"; mean: number }
  | { shape: "die" }
  | { shape: "bern"; p: number }
  | { shape: "bimodal"; m1: number; m2: number; sd: number };

/** 母数が範囲の中か（外なら理由） */
export function checkPopulation(pop: Population): string | undefined {
  switch (pop.shape) {
    case "expo":
      return pop.mean > 0 && Number.isFinite(pop.mean) ? undefined : "平均は0より大きい";
    case "die":
      return undefined;
    case "bern":
      return pop.p > 0 && pop.p < 1 ? undefined : "p は0より大きく1より小さい";
    case "bimodal":
      return pop.sd > 0 && Number.isFinite(pop.m1) && Number.isFinite(pop.m2) ? undefined : "標準偏差は0より大きい";
  }
}

function must(pop: Population) {
  const why = checkPopulation(pop);
  if (why) throw new Error(`母集団の母数が範囲の外：${why}`);
}

/** 母集団（1人分の値）の平均・標準偏差・歪度 */
export function popMoments(pop: Population): { mean: number; sd: number; skew: number } {
  must(pop);
  switch (pop.shape) {
    case "expo":
      return { mean: pop.mean, sd: pop.mean, skew: 2 };
    case "die":
      return { mean: 3.5, sd: Math.sqrt(35 / 12), skew: 0 };
    case "bern": {
      const v = pop.p * (1 - pop.p);
      return { mean: pop.p, sd: Math.sqrt(v), skew: (1 - 2 * pop.p) / Math.sqrt(v) };
    }
    case "bimodal": {
      const h = (pop.m2 - pop.m1) / 2;
      return { mean: (pop.m1 + pop.m2) / 2, sd: Math.sqrt(pop.sd * pop.sd + h * h), skew: 0 };
    }
  }
}

/** n 人の平均 X̄ の理論：平均は μ のまま、標準偏差（標準誤差）は σ/√n、歪度は母集団の歪度÷√n（独立に同じ分布から取るとき） */
export function xbarTheory(pop: Population, n: number): { mean: number; se: number; skew: number } {
  if (!(Number.isInteger(n) && n >= 1)) throw new Error(`n は1以上の整数：${n}`);
  const m = popMoments(pop);
  return { mean: m.mean, se: m.sd / Math.sqrt(n), skew: m.skew / Math.sqrt(n) };
}

/** 1人分の値を1つ（種つき） */
export function sampleOne(rng: Random, pop: Population): number {
  switch (pop.shape) {
    case "expo": {
      let u = 0;
      while (u === 0) u = rng.next();
      return -pop.mean * Math.log(u);
    }
    case "die":
      return 1 + Math.floor(rng.next() * 6);
    case "bern":
      return rng.next() < pop.p ? 1 : 0;
    case "bimodal":
      return (rng.next() < 0.5 ? pop.m1 : pop.m2) + pop.sd * normal(rng);
  }
}

/** 1組：n 人分を取り、その平均。common を渡すと、組の全員に同じずれが加わる（反例：同じ時刻に並んだ n 人。独立が崩れる） */
export function sampleMean(rng: Random, pop: Population, n: number, common?: (rng: Random) => number): number {
  must(pop);
  const shift = common ? common(rng) : 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += sampleOne(rng, pop);
  return s / n + shift;
}

/** 1人分の値の密度（図に描く）：連続は密度、離散（さいころ・0か1）は確率 */
export function popDensity(pop: Population, x: number): number {
  must(pop);
  switch (pop.shape) {
    case "expo":
      return x >= 0 ? Math.exp(-x / pop.mean) / pop.mean : 0;
    case "die":
      return Number.isInteger(x) && x >= 1 && x <= 6 ? 1 / 6 : 0;
    case "bern":
      return x === 1 ? pop.p : x === 0 ? 1 - pop.p : 0;
    case "bimodal": {
      const g = (m: number) => Math.exp(-((x - m) ** 2) / (2 * pop.sd * pop.sd)) / (pop.sd * Math.sqrt(2 * Math.PI));
      return 0.5 * g(pop.m1) + 0.5 * g(pop.m2);
    }
  }
}

/** 並べた x̄ の要約：平均・標準偏差（n で割る）・歪度、と中心±2×標準誤差に入った割合 */
export function summarizeMeans(xs: number[], center: number, se: number) {
  const k = xs.length;
  if (!k) return { count: 0, mean: undefined, sd: undefined, skew: undefined, within2: undefined };
  const mean = xs.reduce((t, x) => t + x, 0) / k;
  const v = xs.reduce((t, x) => t + (x - mean) ** 2, 0) / k;
  const sd = Math.sqrt(v);
  const skew = sd > 0 ? xs.reduce((t, x) => t + ((x - mean) / sd) ** 3, 0) / k : 0;
  const within2 = xs.filter((x) => Math.abs(x - center) <= 2 * se).length;
  return { count: k, mean, sd, skew, within2 };
}
