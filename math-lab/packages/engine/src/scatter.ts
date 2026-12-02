// 散布図の実験（相関・回帰の実験室。stats2-course の issue 609 の段5 の 4。渡辺さん 2026-12-02）：
// 決めた x に y＝α＋βx＋（曲がり）＋誤差 を種つきで起こし、1組（n 点）ごとに相関係数 r・最小二乗の傾き b・決定係数 R² を出す。
// 組を何回も作り、r・b の分布を理論と比べる。画面を持たない純粋関数。
import { chi2Quantile, incBeta, lnGamma, tCdf } from "./dists";
import { normalCdf } from "./lab";
import { normal, type Random } from "./random";

/** 散布図の起き方。
 *  line：x を xmin〜xmax に n 点等間隔に置き、y＝α＋βx＋curve·(x−xc)²＋σε（ε は標準正規。curve≠0 は曲がった平均＝反例）。
 *  indep：x と y が独立にそれぞれ正規分布（平均 0・標準偏差 1）に従う n 組（関係がない。④-59）。
 *  confound：気温 z を levels の値ごとに m 日ずつ置き、x＝ax＋cx·z＋σx·ε₁、y＝ay＋cy·z＋σy·ε₂（x と y は z だけでつながる。擬相関・偏相関） */
export type ScatterSpec =
  | {
      kind: "line";
      n: number;
      xmin: number;
      xmax: number;
      alpha: number;
      beta: number;
      sigma: number;
      curve?: number;
      xc?: number;
    }
  | { kind: "indep"; n: number }
  | {
      kind: "confound";
      levels: number[];
      m: number;
      ax: number;
      cx: number;
      sx: number;
      ay: number;
      cy: number;
      sy: number;
    };

export type ScatterSet = { x: number[]; y: number[]; z?: number[] };
export type Fit = { n: number; r: number; a: number; b: number; r2: number; sx: number; sy: number };

export function checkScatter(s: ScatterSpec): string | undefined {
  if (s.kind === "line") {
    if (!Number.isInteger(s.n) || s.n < 3) return "点の数 n は3以上の整数";
    if (!(s.xmax > s.xmin)) return "x の範囲は xmin＜xmax";
    if (!(s.sigma > 0)) return "誤差の標準偏差 σ は正";
    return undefined;
  }
  if (s.kind === "indep") return Number.isInteger(s.n) && s.n >= 3 ? undefined : "組の数 n は3以上の整数";
  if (s.levels.length < 1 || !Number.isInteger(s.m) || s.m < 3) return "気温の値は1つ以上、それぞれ3日以上";
  if (!(s.sx > 0 && s.sy > 0)) return "誤差の標準偏差は正";
  return undefined;
}

function must(s: ScatterSpec) {
  const why = checkScatter(s);
  if (why) throw new Error(`散布図の起き方が範囲の外：${why}`);
}

/** line の x の置き方（等間隔） */
export function designX(s: Extract<ScatterSpec, { kind: "line" }>): number[] {
  return Array.from({ length: s.n }, (_, i) => s.xmin + ((s.xmax - s.xmin) * i) / (s.n - 1));
}

/** line の x での y の平均（本当の平均） */
export function meanY(s: Extract<ScatterSpec, { kind: "line" }>, x: number): number {
  return s.alpha + s.beta * x + (s.curve ?? 0) * (x - (s.xc ?? 0)) ** 2;
}

/** 1組を種つきで起こす。line は誤差の乱数 eps を返すので、σ だけを変えた組を同じ乱数から作れる（同じ条件は同じ標本で） */
export function scatterSet(rng: Random, s: ScatterSpec): ScatterSet & { eps?: number[] } {
  must(s);
  if (s.kind === "line") {
    const x = designX(s);
    const eps = x.map(() => normal(rng));
    return { x, y: x.map((v, i) => meanY(s, v) + s.sigma * eps[i]!), eps };
  }
  if (s.kind === "indep") {
    const x: number[] = [],
      y: number[] = [];
    for (let i = 0; i < s.n; i++) {
      x.push(normal(rng));
      y.push(normal(rng));
    }
    return { x, y };
  }
  const x: number[] = [],
    y: number[] = [],
    z: number[] = [];
  for (const lv of s.levels)
    for (let i = 0; i < s.m; i++) {
      z.push(lv);
      x.push(s.ax + s.cx * lv + s.sx * normal(rng));
      y.push(s.ay + s.cy * lv + s.sy * normal(rng));
    }
  return { x, y, z };
}

/** 最小二乗の単回帰と相関係数（S_xx・S_yy が正のとき） */
export function fitLine(x: number[], y: number[]): Fit {
  const n = x.length;
  const mx = x.reduce((a, v) => a + v, 0) / n,
    my = y.reduce((a, v) => a + v, 0) / n;
  let sxx = 0,
    syy = 0,
    sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i]! - mx,
      dy = y[i]! - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  const b = sxy / sxx;
  const r = sxy / Math.sqrt(sxx * syy);
  const a = my - b * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (y[i]! - a - b * x[i]!) ** 2;
  return { n, r, a, b, r2: 1 - sse / syy, sx: Math.sqrt(sxx / (n - 1)), sy: Math.sqrt(syy / (n - 1)) };
}

/** 気温 z を取り除いたあとの x と y の相関（偏相関係数。④-49 と同じ形：r_xy·z＝(r_xy − r_xz·r_yz)／√((1−r_xz²)(1−r_yz²))。
 *  x・y をそれぞれ z に直線で当てはめた残差どうしの相関と、どの組でもちょうど等しい） */
export function withinR(set: ScatterSet): number {
  const z = set.z ?? set.x.map(() => 0);
  const rxy = fitLine(set.x, set.y).r,
    rxz = fitLine(z, set.x).r,
    ryz = fitLine(z, set.y).r;
  return (rxy - rxz * ryz) / Math.sqrt((1 - rxz * rxz) * (1 - ryz * ryz));
}

/** 偏相関（取り除く変数 1 つ）の、本当の偏相関が 0 のときの分布 P(r≦q)：T＝r√(n−3)／√(1−r²) が t(n−3) に従う */
export function partialNullCdf(n: number, q: number): number {
  if (q <= -1) return 0;
  if (q >= 1) return 1;
  return tCdf((q * Math.sqrt(n - 3)) / Math.sqrt(1 - q * q), n - 3);
}

/** H 個の値の中央値（標本の中央値）が、理論の分布関数 F のもとで外に出る確率が 5% 以下の範囲 [lo, hi]（両側 2.5% 以下ずつ。H が奇数ならちょうど）。
 *  中央値≦q は「q 以下の値が ⌈H/2⌉ 個以上」と同じで、その個数は二項分布 B(H, F(q)) に従う（P(B≧k)＝I_F(q)(k, H−k＋1)）。
 *  分布関数の逆を二分法で解く（a〜b の範囲で）。正規の近似を使わない（docs/rollout.md 6） */
export function medianBand(H: number, F: (q: number) => number, a: number, b: number): [number, number] {
  // 中央値は、H が奇数なら k＝(H＋1)/2 番目、偶数なら k 番目と k＋1 番目の平均。平均は2つの間にあるので、
  // 下の端は k 番目の 2.5% 点、上の端は k＋1 番目の 97.5% 点にすると、外に出る確率はちょうど 5% 以下（2.5%＋2.5% で上から抑えられる）。
  // 外に出る確率の上限が正確に言えるので、行を合わせた「どれかが外に出る」も正確な上限で出せる（anyOut。stats2-course の issue 659）
  const kLo = Math.ceil(H / 2),
    kHi = H % 2 === 0 ? kLo + 1 : kLo;
  const pLe = (k: number, q: number) => incBeta(k, H - k + 1, Math.min(1, Math.max(0, F(q))));
  const solve = (k: number, target: number) => {
    let lo = a,
      hi = b;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      if (pLe(k, mid) < target) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  return [solve(kLo, 0.025), solve(kHi, 0.975)];
}

/** 正規分布に従う H 個の値の標本標準偏差（n−1 で割る）が約 95% 入る範囲：(H−1)s²／σ² が χ²(H−1) に従う */
export function sdBand(H: number, sigma: number): [number, number] {
  const k = H - 1;
  return [sigma * Math.sqrt(chi2Quantile(0.025, k) / k), sigma * Math.sqrt(chi2Quantile(0.975, k) / k)];
}

/** line で、点 x0 の見込み ŷ(x0) の標準偏差（x を決めた正規誤差）：σ√(1/n＋(x0−x̄)²／S_xx） */
export function fitSdAt(s: Extract<ScatterSpec, { kind: "line" }>, x0: number): number {
  const x = designX(s);
  const mx = x.reduce((a, v) => a + v, 0) / x.length;
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  return s.sigma * Math.sqrt(1 / x.length + (x0 - mx) ** 2 / sxx);
}

/** line（曲がりなし）の r の分布関数 P(r≦q)（q＞0。b＜0 の確率は含めない近似。rMedian と同じ前提で、Φ(−δ) が小さいとき） */
export function rCdf(s: Extract<ScatterSpec, { kind: "line" }>, q: number): number {
  const x = designX(s);
  const mx = x.reduce((a, v) => a + v, 0) / x.length;
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  const lambda = (s.beta * s.beta * sxx) / (s.sigma * s.sigma);
  return q <= 0 ? 0 : r2Cdf(s.n, lambda, q * q);
}

/** ④-59：独立な正規の2変数 n 組の r について P(|r|≧c)（T＝r√(n−2)/√(1−r²) が t(n−2) に従う） */
export function rNullTail(n: number, c: number): number {
  if (!(n >= 3)) throw new Error("rNullTail：n は3以上");
  if (c <= 0) return 1;
  if (c >= 1) return 0;
  const t = (c * Math.sqrt(n - 2)) / Math.sqrt(1 - c * c);
  return 2 * (1 - tCdf(t, n - 2));
}

/** ④-59：独立な正規の2変数 n 組の r の密度 f(r)＝(1−r²)^((n−4)/2)／B(1/2, (n−2)/2)（−1＜r＜1） */
export function rNullDensity(n: number, r: number): number {
  if (Math.abs(r) >= 1) return 0;
  const lnB = lnGamma(0.5) + lnGamma((n - 2) / 2) - lnGamma((n - 1) / 2);
  return Math.exp(((n - 4) / 2) * Math.log(1 - r * r) - lnB);
}

/** x を決めた正規誤差の単回帰で、R² の分布 P(R²≦u)。R² は非心ベータ分布 B(1/2, (n−2)/2; λ)、λ＝β²S_xx/σ²
 *  （ポアソンの重み e^(−λ/2)(λ/2)^j/j! で I_u(1/2＋j, (n−2)/2) を混ぜる）。曲がりがあるときは使わない */
export function r2Cdf(n: number, lambda: number, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const h = lambda / 2;
  let total = 0,
    lw = -h;
  for (let j = 0; j < 2000; j++) {
    if (j > 0) lw += Math.log(h) - Math.log(j);
    const w = Math.exp(lw);
    total += w * incBeta(0.5 + j, (n - 2) / 2, u);
    if (j > h && w < 1e-14) break;
  }
  return Math.min(1, total);
}

/** line（曲がりなし）の r の中央値。r の符号は b の符号（b は N(β, σ²/S_xx)）なので、β＞0 で b＜0 の確率 Φ(−δ) が
 *  小さいとき（δ＝β√S_xx/σ）、中央値は R² の中央値の平方根（誤差は Φ(−δ) 以下）。bnegProb も返す */
export function rMedian(s: Extract<ScatterSpec, { kind: "line" }>): { median: number; bnegProb: number } {
  must(s);
  const x = designX(s);
  const mx = x.reduce((a, v) => a + v, 0) / x.length;
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  const lambda = (s.beta * s.beta * sxx) / (s.sigma * s.sigma);
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (r2Cdf(s.n, lambda, mid) < 0.5) lo = mid;
    else hi = mid;
  }
  const delta = (Math.abs(s.beta) * Math.sqrt(sxx)) / s.sigma;
  const bneg = normalCdf(-delta);
  return { median: Math.sign(s.beta || 1) * Math.sqrt((lo + hi) / 2), bnegProb: bneg };
}

/** line の傾き b の標準偏差 σ/√S_xx（x を決めた正規誤差の単回帰） */
export function slopeSd(s: Extract<ScatterSpec, { kind: "line" }>): number {
  const x = designX(s);
  const mx = x.reduce((a, v) => a + v, 0) / x.length;
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  return s.sigma / Math.sqrt(sxx);
}

/** line の、点 x0 での当てはめた直線の見込み ŷ(x0) の平均（多くの組の平均）。最小二乗は本当の平均の並び m(x) を
 *  直線に射影するので、E[ŷ(x0)]＝ā＋b̄(x0−x̄)（ā＝m の平均、b̄＝Σ(x−x̄)m(x)／S_xx）。曲がりがあると本当の平均 m(x0) とずれる */
export function fitMeanAt(s: Extract<ScatterSpec, { kind: "line" }>, x0: number): number {
  const x = designX(s);
  const m = x.map((v) => meanY(s, v));
  const mx = x.reduce((a, v) => a + v, 0) / x.length,
    mm = m.reduce((a, v) => a + v, 0) / m.length;
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  const bb = x.reduce((a, v, i) => a + (v - mx) * m[i]!, 0) / sxx;
  return mm + bb * (x0 - mx);
}
