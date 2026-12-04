// 実験計画・分散分析の実験室（model: doe。stats2-course の issue 695）の計算。画面を持たない純粋関数。
// 理論の値は教材の主張から出す：④-66（データの分散の分解を N 倍すると平方和の分解）・④-36（H₀ のもとで F は F(g−1, n−g)）・
//   ④-55（ボンフェローニ）・④-29（完全無作為化）・④-82（組の中の割り付けの分散 ΣD_j²÷m²）・④-54（全部くじの分散）。
// 起こす側は種つき乱数だけを使う（守ること 2）。
import { normal, sampleWithout, type Random } from "./random";
import { incBeta, lnGamma, tCdf } from "./dists";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const mean = (xs: readonly number[]) => sum(xs) / xs.length;

/** 一元配置の平方和：全体（別に計算）・群の間・群の中と F。群は2つ以上、全体の数は群の数より多い */
export function anova(groups: readonly (readonly number[])[]) {
  const g = groups.length,
    all = groups.flat(),
    n = all.length;
  if (g < 2 || n <= g || groups.some((x) => x.length < 1))
    throw new Error(`anova：群は2つ以上、全体の数は群の数より多い（${g}・${n}）`);
  const M = mean(all);
  const sst = sum(all.map((x) => (x - M) ** 2));
  const ssb = sum(groups.map((x) => x.length * (mean(x) - M) ** 2));
  const ssw = sum(groups.map((x) => sum(x.map((v) => (v - mean(x)) ** 2))));
  const msb = ssb / (g - 1),
    msw = ssw / (n - g);
  return { sst, ssb, ssw, msb, msw, F: msw > 0 ? msb / msw : Infinity, df1: g - 1, df2: n - g };
}

/** F(d1, d2) の上側確率（正則化不完全ベータ関数から） */
export function fSf(x: number, d1: number, d2: number): number {
  if (!(d1 > 0 && d2 > 0)) throw new Error(`fSf：自由度は正（${d1}・${d2}）`);
  if (x <= 0) return 1;
  return incBeta(d2 / 2, d1 / 2, d2 / (d2 + d1 * x));
}
/** F(d1, d2) の密度 */
export function fPdf(x: number, d1: number, d2: number): number {
  if (x <= 0) return 0;
  const lb = lnGamma(d1 / 2) + lnGamma(d2 / 2) - lnGamma((d1 + d2) / 2);
  return Math.exp(
    (d1 / 2) * Math.log(d1 / d2) + (d1 / 2 - 1) * Math.log(x) - ((d1 + d2) / 2) * Math.log(1 + (d1 * x) / d2) - lb,
  );
}
/** F(d1, d2) の上側 alpha の点（二分法） */
export function fCrit(d1: number, d2: number, alpha = 0.05): number {
  let lo = 0,
    hi = 1;
  while (fSf(hi, d1, d2) > alpha) hi *= 2;
  for (let i = 0; i < 200; i++) {
    const m = (lo + hi) / 2;
    if (fSf(m, d1, d2) > alpha) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
/** H₀ のもとの F の平均 d2÷(d2−2)（d2＞2） */
export function fMean(d2: number): number {
  if (!(d2 > 2)) throw new Error(`fMean：群の中の自由度は 2 より大きい（${d2}）`);
  return d2 / (d2 - 2);
}
/** t(df) の両側の p 値 */
export function tTwoSided(t: number, df: number): number {
  return 2 * (1 - tCdf(Math.abs(t), df));
}
/** 2 群だけで分散をまとめた t（プールした分散） */
export function pooledT(a: readonly number[], b: readonly number[]) {
  const n1 = a.length,
    n2 = b.length,
    df = n1 + n2 - 2;
  const ss = sum(a.map((x) => (x - mean(a)) ** 2)) + sum(b.map((x) => (x - mean(b)) ** 2));
  const sp2 = ss / df;
  return { t: (mean(a) - mean(b)) / Math.sqrt(sp2 * (1 / n1 + 1 / n2)), df };
}

/** H₀ の1回の実験：g 群 × n 店の値（標準正規の週の揺れ） */
export function drawNull(r: Random, g: number, n: number): number[][] {
  return Array.from({ length: g }, () => Array.from({ length: n }, () => normal(r)));
}
/** 2 群ずつ全部の通りで t 検定（有意水準 alpha）。どれかが有意か */
export function anyPairSig(groups: readonly (readonly number[])[], alpha: number): boolean {
  for (let i = 0; i < groups.length; i++)
    for (let j = i + 1; j < groups.length; j++) {
      const { t, df } = pooledT(groups[i]!, groups[j]!);
      if (tTwoSided(t, df) < alpha) return true;
    }
  return false;
}

// ---- 割り付け（C・E・F）：店 N＝28、規模の順位 k＝0〜27、値＝規模の効き方 b×k＋週の揺れ（標準偏差 SIGMA） ----
/** 参考：H₀ のもと 5 群 × 7 店で 2 群ずつ 10 通りの t 検定（両側 5%）の「どれかが有意」の割合と、
 *  ボンフェローニ（1 通り 0.5%）の割合。閉じた式がないので、公開前の独立な読み直し（2026-12-04）で
 *  20 万回起こした値を決めて書く。画面の文はここからだけ出す（書き写さない。stats2-course の issue 695・698）。
 *  doe.test.ts が drawNull・anyPairSig で起こした割合と、標準誤差の 5 倍の幅で照らす */
export const MULTI_REF = 0.2875;
export const BONF_REF = 0.0408;

export const SHOPS = 28;
export const SIGMA = 1;
const rankVar = (SHOPS * (SHOPS + 1)) / 12; // 0〜N−1 の順位の、N−1 で割った分散
/** 1 回の週の店の値（効果なし） */
export function drawShops(r: Random, b: number): number[] {
  return Array.from({ length: SHOPS }, (_, k) => b * k + SIGMA * normal(r));
}
/** 完全無作為化（14 店ずつ）の効果の推定：処置−比べる側（効果 delta を処置の店に足す） */
export function crdEstimate(r: Random, y: readonly number[], delta = 0): number {
  const idx = sampleWithout(
    r,
    y.map((_, i) => i),
    y.length / 2,
  );
  const tr = new Set(idx);
  const a = y.filter((_, i) => tr.has(i)).map((v) => v + delta),
    c = y.filter((_, i) => !tr.has(i));
  return mean(a) - mean(c);
}
/** 対にした割り付け（規模の順に 2 店ずつの組の中でくじ）の効果の推定 */
export function pairEstimate(r: Random, y: readonly number[], delta = 0): number {
  let s = 0;
  for (let j = 0; j < y.length / 2; j++) {
    const a = y[2 * j]!,
      b = y[2 * j + 1]!;
    s += r.next() < 0.5 ? a + delta - b : b + delta - a;
  }
  return s / (y.length / 2);
}
/** 大きい店から処置に入れる（反例 bigfirst）の効果の推定 */
export function bigFirstEstimate(y: readonly number[], delta = 0): number {
  const h = y.length / 2;
  return mean(y.slice(h).map((v) => v + delta)) - mean(y.slice(0, h));
}
/** 理論：対にした割り付けの分散（④-82 を週の揺れで平均：組の中の差の 2 乗の期待値 b²＋2σ²）÷組の数 */
export function pairVar(b: number): number {
  return (b * b + 2 * SIGMA * SIGMA) / (SHOPS / 2);
}
/** 理論：全部くじの分散 S²(1/n₁＋1/n₀)（S² の期待値 b²·順位の分散＋σ²） */
export function crdVar(b: number): number {
  return (b * b * rankVar + SIGMA * SIGMA) * (4 / SHOPS);
}
/** 理論：大きい店から入れたときの推定の中心（規模の差 b×（上半分と下半分の順位の平均の差 14）） */
export function bigFirstBias(b: number): number {
  return b * (SHOPS / 2);
}
/** 応用：全部くじの店の数 nCrd と同じ分散に要る店の数（似かた s：対の分散は全部くじの 1−s 倍）。組なので偶数に切り上げる */
export function pairShopsNeeded(nCrd: number, s: number): number {
  if (!(s >= 0 && s < 1)) throw new Error(`pairShopsNeeded：似かたは 0 以上 1 未満（${s}）`);
  const raw = nCrd * (1 - s);
  return Math.max(2, 2 * Math.ceil(raw / 2 - 1e-9));
}
