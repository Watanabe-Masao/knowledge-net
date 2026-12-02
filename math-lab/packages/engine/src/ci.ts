// 信頼区間の実験（信頼区間の実験室。stats2-course の issue 609。渡辺さん 2026-12-01「この案で」）：
// 母集団から n 個を種つきで取り、作り方ごとに1本の区間を作る。区間を何本も作り、母数（μ または p）を含む本数を数える。画面を持たない純粋関数。
// 含む確率の理論は、正規分布の近似ではなく、母集団と作り方ごとの正確な値（式で出せない組み合わせは undefined）。
import { incGamma, tQuantile, tCdf } from "./dists";
import { normalCdf, normalQuantile } from "./lab";
import { normal, type Random } from "./random";

export type CiPop =
  | { shape: "normal"; mean: number; sd: number }
  | { shape: "expo"; mean: number }
  | { shape: "bern"; p: number };

/** 作り方：z-known＝σ を知っていて x̄±z·σ/√n、z-s＝σ の代わりに s で z のまま、t＝s と t 分布の点、wald＝割合の p̂±z·√(p̂(1−p̂)/n) */
export type CiMethod = "z-known" | "z-s" | "t" | "wald";

export type CiSpec = {
  pop: CiPop;
  n: number;
  /** 信頼係数（0.95 など） */
  level: number;
  method: CiMethod;
  /** 取り方の偏り：取った値のそれぞれに足す量（反例：偏った取り方。0 なら偏りなし） */
  bias?: number;
};

/** 母集団の母数（含むかを見る値）と標準偏差 */
export function ciPopMoments(pop: CiPop): { mean: number; sd: number } {
  switch (pop.shape) {
    case "normal":
      return { mean: pop.mean, sd: pop.sd };
    case "expo":
      return { mean: pop.mean, sd: pop.mean };
    case "bern":
      return { mean: pop.p, sd: Math.sqrt(pop.p * (1 - pop.p)) };
  }
}

/** 範囲の外なら理由 */
export function checkCiSpec(sp: CiSpec): string | undefined {
  const { pop, n, level, method } = sp;
  if (!(Number.isInteger(n) && n >= 2)) return `n は2以上の整数：${n}`;
  if (!(level > 0 && level < 1)) return `信頼係数は0より大きく1より小さい：${level}`;
  if (pop.shape === "normal" && !(pop.sd > 0)) return "標準偏差は0より大きい";
  if (pop.shape === "expo" && !(pop.mean > 0)) return "平均は0より大きい";
  if (pop.shape === "bern" && !(pop.p > 0 && pop.p < 1)) return "p は0より大きく1より小さい";
  if ((method === "wald") !== (pop.shape === "bern")) return "割合の作り方（wald）は 0か1 の母集団だけ";
  return undefined;
}
function must(sp: CiSpec) {
  const why = checkCiSpec(sp);
  if (why) throw new Error(`信頼区間の条件が範囲の外：${why}`);
}

/** 区間の確率点（z または t の上側 (1−level)/2 の点） */
const points = new Map<string, number>();
export function ciPoint(sp: Pick<CiSpec, "level" | "method" | "n">): number {
  // 区間を何千本も作るので、同じ条件の点は覚えておく（t の点は二分法で求めるので重い）
  const key = `${sp.level}|${sp.method === "t" ? `t${sp.n}` : "z"}`;
  const hit = points.get(key);
  if (hit !== undefined) return hit;
  const q = (1 + sp.level) / 2;
  const v = sp.method === "t" ? tQuantile(q, sp.n - 1) : normalQuantile(q);
  if (points.size > 500) points.clear();
  points.set(key, v);
  return v;
}

function drawOne(rng: Random, pop: CiPop): number {
  switch (pop.shape) {
    case "normal":
      return pop.mean + pop.sd * normal(rng);
    case "expo": {
      let u = 0;
      while (u === 0) u = rng.next();
      return -pop.mean * Math.log(u);
    }
    case "bern":
      return rng.next() < pop.p ? 1 : 0;
  }
}

export type Interval = { lo: number; hi: number; center: number; half: number; covers: boolean };

/** 1本の区間（n 個を取って作る） */
export function makeInterval(rng: Random, sp: CiSpec): Interval {
  must(sp);
  const { n } = sp;
  const b = sp.bias ?? 0;
  let s1 = 0,
    s2 = 0;
  for (let i = 0; i < n; i++) {
    const x = drawOne(rng, sp.pop) + b;
    s1 += x;
    s2 += x * x;
  }
  const m = s1 / n;
  const s = Math.sqrt(Math.max(0, (s2 - n * m * m) / (n - 1)));
  const c = ciPoint(sp);
  const sigma = ciPopMoments(sp.pop).sd;
  const half =
    sp.method === "z-known"
      ? (c * sigma) / Math.sqrt(n)
      : sp.method === "wald"
        ? c * Math.sqrt((m * (1 - m)) / n)
        : (c * s) / Math.sqrt(n);
  const mu = ciPopMoments(sp.pop).mean;
  return { lo: m - half, hi: m + half, center: m, half, covers: m - half <= mu && mu <= m + half };
}

/** 区間の幅の理論（z-known は決まった値。t・z-s は E(s)≒σ として近似せず undefined。wald も値ごとに違うので undefined） */
export function ciWidth(sp: CiSpec): number | undefined {
  must(sp);
  return sp.method === "z-known" ? (2 * ciPoint(sp) * ciPopMoments(sp.pop).sd) / Math.sqrt(sp.n) : undefined;
}

/** 区間が母数を含む確率の正確な値（式で出せない組み合わせは undefined） */
export function ciCoverage(sp: CiSpec): number | undefined {
  must(sp);
  const { pop, n } = sp;
  const b = sp.bias ?? 0;
  const c = ciPoint(sp);
  const { mean: mu, sd: sigma } = ciPopMoments(pop);
  if (sp.method === "z-known") {
    const h = (c * sigma) / Math.sqrt(n);
    // 含む ⇔ μ−h ≦ X̄ ≦ μ＋h（X̄ は偏りを足した値の平均）
    if (pop.shape === "normal") {
      const d = (b * Math.sqrt(n)) / sigma;
      return normalCdf(c - d) - normalCdf(-c - d);
    }
    if (pop.shape === "expo") {
      // n 個の和はガンマ分布（形 n・尺度 θ）。X̄＝和/n＋b
      const cdf = (m: number) => (m - b <= 0 ? 0 : incGamma(n, ((m - b) * n) / pop.mean));
      return cdf(mu + h) - cdf(mu - h);
    }
    return undefined;
  }
  if (b !== 0) return undefined;
  if (pop.shape === "normal" && sp.method === "t") return sp.level;
  if (pop.shape === "normal" && sp.method === "z-s") return 2 * tCdf(c, n - 1) - 1; // (X̄−μ)/(s/√n) は t(n−1)
  if (pop.shape === "bern" && sp.method === "wald") {
    let t = 0,
      lp = n * Math.log(1 - pop.p);
    for (let k = 0; k <= n; k++) {
      if (k > 0) lp += Math.log((n - k + 1) / k) + Math.log(pop.p / (1 - pop.p));
      const ph = k / n;
      const half = c * Math.sqrt((ph * (1 - ph)) / n);
      if (ph - half <= pop.p && pop.p <= ph + half) t += Math.exp(lp);
    }
    return t;
  }
  return undefined;
}

/**
 * 区間を k 本作ったとき、母数を含む本数がどこまで揺れるか（含む確率 p、本数は二項分布 B(k, p)）。
 * 確率の高い本数から順に足していき、mass 以上になった本数の範囲 [lo, hi] と、その範囲に入る確率 prob を返す
 * （二項分布は山が1つなので、範囲は続いた本数になる）。正規分布で近似しないので、p が 0 や 1 に近くても範囲が 0 本より下や k 本より上に出ない。
 * 信頼区間の実験室の「含む本数の揺れ」の目安（stats2-course の issue 609、12-01 の指摘：正規の近似では 380 人の反例で約95% のはずが約84%）。
 */
/**
 * 目安の行が k 行あるとき、理論どおりでもどれかが外に出る確率（製本 ⑦ の 2。stats2-course の issue 659）。
 * out は行ごとの外に出る確率（正確な値か、正確な上限）。
 * together（同じデータ・同じ乱数から作った行）：行どうしは独立でないので、和で上から抑える（上限は 1）。返す値は上限。
 * そうでなければ（別々の乱数で作った独立な行）：全部が中に入る確率の余事象 1−Π(1−out)。out が上限なら、これも上限。
 * 行ごとの確率が近似だけのときは、この関数を使わない（近似の和や積を「最大で」と言わない）。
 */
export function anyOut(out: number[], together: boolean): number {
  if (out.some((q) => !(q >= 0 && q <= 1))) throw new Error(`anyOut：行ごとの確率は 0〜1（${out.join(", ")}）`);
  return together
    ? Math.min(
        1,
        out.reduce((a, q) => a + q, 0),
      )
    : 1 - out.reduce((a, q) => a * (1 - q), 1);
}

export function countBand(k: number, p: number, mass = 0.95): { lo: number; hi: number; prob: number } {
  if (!Number.isInteger(k) || k < 1) throw new Error(`countBand：本数 k は1以上の整数（${k}）`);
  if (!(p >= 0 && p <= 1)) throw new Error(`countBand：含む確率 p は 0〜1（${p}）`);
  if (p === 0) return { lo: 0, hi: 0, prob: 1 };
  if (p === 1) return { lo: k, hi: k, prob: 1 };
  // 対数で二項の確率を作る（k が何千でもあふれない）
  const lq = Math.log(1 - p),
    lr = Math.log(p / (1 - p));
  const pmf: number[] = new Array(k + 1);
  let lp = k * lq;
  for (let j = 0; j <= k; j++) {
    if (j > 0) lp += Math.log((k - j + 1) / j) + lr;
    pmf[j] = Math.exp(lp);
  }
  const at = (j: number) => pmf[j] ?? 0;
  let lo = Math.min(k, Math.floor((k + 1) * p)); // 最頻値
  let hi = lo,
    prob = at(lo);
  while (prob < mass && (lo > 0 || hi < k)) {
    const left = lo > 0 ? at(lo - 1) : -1,
      right = hi < k ? at(hi + 1) : -1;
    if (left >= right) prob += at(--lo);
    else prob += at(++hi);
  }
  return { lo, hi, prob: Math.min(1, prob) };
}
