// 標本平均の実験（中心極限定理の実験室。stats2-course の issue 609。渡辺さん 2026-11-30）：
// 母集団（4つの形）から n 人分を種つきで取り、その平均（1組の x̄）を何組も並べる。画面を持たない純粋関数。
// 母集団の形：右に長い（指数。待ち時間）・平ら（さいころの目）・0か1（買ったか）・二山（2つの売場の客。2つの正規の半々の混合）
import { normalCdf } from "./lab";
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

/** 1組：n 人分を取り、その平均。common を渡すと、組の全員に同じ上乗せが加わる（反例：同じ時刻に並んだ n 人。独立が崩れる）。
 *  each を渡すと、1人ずつ別々の上乗せが加わる（反例の比べる相手：いろいろな時刻からばらばらに選んだ n 人。1人分の分布は崩した側と同じで、独立だけが違う） */
export function sampleMean(
  rng: Random,
  pop: Population,
  n: number,
  common?: (rng: Random) => number,
  each?: (rng: Random) => number,
): number {
  must(pop);
  const shift = common ? common(rng) : 0;
  let s = 0;
  for (let i = 0; i < n; i++) s += sampleOne(rng, pop) + (each ? each(rng) : 0);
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

/** n 人の平均 X̄ が μ±c×標準誤差 に入る確率（正規分布の近似ではなく、母集団の形ごとの正確な値。B-02 の照らしの数）。
 *  待ち時間（指数）：n 人の和はガンマ分布（形 n）→ ポアソンの和で累積。さいころ：n 個の目の和の分布を畳み込みで。
 *  0か1：買った人数は二項分布。二山：n 人のうち右の山から来た人数 k（二項・1/2）ごとに、平均は正規分布（平均がずれ、分散 sd²/n） */
export function xbarWithin(pop: Population, n: number, c: number): number {
  const th = xbarTheory(pop, n);
  const lo = th.mean - c * th.se,
    hi = th.mean + c * th.se;
  const eps = 1e-9; // 刻みの値が境目ちょうどのとき、内に数える
  switch (pop.shape) {
    case "expo": {
      // P(S ≤ s)＝1−Σ_{j<n} e^{−x} x^j / j!（x＝s/θ、S は n 人の和）
      const cdf = (m: number) => {
        if (m <= 0) return 0;
        const x = (n * m) / pop.mean;
        let term = Math.exp(-x),
          sum = term;
        for (let j = 1; j < n; j++) {
          term *= x / j;
          sum += term;
        }
        return 1 - sum;
      };
      return cdf(hi) - cdf(lo);
    }
    case "die": {
      let dist = [1]; // 和の分布（添え字＝和−n×1 ではなく、和そのものの 0 から）
      for (let i = 0; i < n; i++) {
        const next = Array.from({ length: dist.length + 6 }, () => 0);
        dist.forEach((p, s0) => {
          for (let f = 1; f <= 6; f++) next[s0 + f]! += p / 6;
        });
        dist = next;
      }
      return dist.reduce((t, p, sum) => (sum / n >= lo - eps && sum / n <= hi + eps ? t + p : t), 0);
    }
    case "bern": {
      let t = 0,
        lp = n * Math.log(1 - pop.p); // k＝0 の確率の対数
      for (let k = 0; k <= n; k++) {
        if (k > 0) lp += Math.log((n - k + 1) / k) + Math.log(pop.p / (1 - pop.p));
        if (k / n >= lo - eps && k / n <= hi + eps) t += Math.exp(lp);
      }
      return t;
    }
    case "bimodal": {
      const s = pop.sd / Math.sqrt(n);
      let t = 0,
        lp = n * Math.log(0.5);
      for (let k = 0; k <= n; k++) {
        if (k > 0) lp += Math.log((n - k + 1) / k);
        const m = (k * pop.m2 + (n - k) * pop.m1) / n;
        t += Math.exp(lp) * (normalCdf((hi - m) / s) - normalCdf((lo - m) / s));
      }
      return t;
    }
  }
}
