// 件数の実験（ポアソン分布の実験室。stats2-course の issue 609。渡辺さん 2026-12-02）：
// 1時間を n 個の小さな区切りに分け、区切りごとに確率 λ/n で「起きる」を種つきで起こし、その1時間の件数を数える。
// 何時間分もくり返して、件数ごとの時間の数を棒に積む。区切りを細かくすると、件数の分布は二項分布 B(n, λ/n) からポアソン分布 Po(λ) に移る。
// 画面を持たない純粋関数。
import { lnFact } from "./lab";
import type { Random } from "./random";

/** 件数の起き方。
 *  slots：割合 λ が一定で、区切りどうし独立（ポアソン過程を n 個の区切りで近づけたもの）。
 *  mix：時間ごとに割合が変わる（1時間ずつ、割合 a か b を半々で選ぶ。平均は (a＋b)/2）。反例：割合が一定でない */
export type CountProc = { kind: "slots"; lam: number; n: number } | { kind: "mix"; a: number; b: number; n: number };

/** 起き方の母数が範囲の中か（外なら理由） */
export function checkCount(p: CountProc): string | undefined {
  if (!Number.isInteger(p.n) || p.n < 1) return "区切りの数 n は1以上の整数";
  const lams = p.kind === "slots" ? [p.lam] : [p.a, p.b];
  for (const l of lams) {
    if (!(l > 0) || !Number.isFinite(l)) return "1時間あたりの平均件数は0より大きい";
    if (l > p.n) return "区切りごとの確率 λ/n が1を超える（区切りを細かくする）";
  }
  return undefined;
}

function must(p: CountProc) {
  const why = checkCount(p);
  if (why) throw new Error(`件数の起き方が範囲の外：${why}`);
}

/** 割合 l で1時間分（n 個の区切り）を起こした件数 */
function slotsHour(rng: Random, l: number, n: number): number {
  const q = l / n;
  let c = 0;
  for (let i = 0; i < n; i++) if (rng.next() < q) c++;
  return c;
}

/** 1時間分の件数を種つきで起こす */
export function countHour(rng: Random, p: CountProc): number {
  must(p);
  if (p.kind === "slots") return slotsHour(rng, p.lam, p.n);
  const l = rng.next() < 0.5 ? p.a : p.b;
  return slotsHour(rng, l, p.n);
}

/** 二項分布 B(n, q) の確率（k＝0〜kmax）。対数で作る（n が何千でもあふれない） */
function binomPmfLog(n: number, q: number, kmax: number): number[] {
  const out: number[] = [];
  for (let k = 0; k <= kmax; k++) {
    if (k > n) out.push(0);
    else out.push(Math.exp(lnFact(n) - lnFact(k) - lnFact(n - k) + k * Math.log(q) + (n - k) * Math.log1p(-q)));
  }
  return out;
}

/** 起き方の理論の確率（k＝0〜kmax）。slots は B(n, λ/n)、mix は2つの二項分布の半々の混合 */
export function countPmf(p: CountProc, kmax: number): number[] {
  must(p);
  if (p.kind === "slots") return binomPmfLog(p.n, p.lam / p.n, kmax);
  const A = binomPmfLog(p.n, p.a / p.n, kmax),
    B = binomPmfLog(p.n, p.b / p.n, kmax);
  return A.map((x, k) => (x + (B[k] ?? 0)) / 2);
}

/** 起き方の理論の平均と分散。
 *  slots：平均 λ、分散 λ(1−λ/n)（n→∞ で λ）。
 *  mix：平均 m＝(a＋b)/2。分散＝時間の中の分散の平均＋割合のばらつき＝{a(1−a/n)＋b(1−b/n)}/2＋((a−b)/2)² */
export function countMoments(p: CountProc): { mean: number; variance: number } {
  must(p);
  if (p.kind === "slots") return { mean: p.lam, variance: p.lam * (1 - p.lam / p.n) };
  const m = (p.a + p.b) / 2;
  const within = (p.a * (1 - p.a / p.n) + p.b * (1 - p.b / p.n)) / 2;
  return { mean: m, variance: within + ((p.a - p.b) / 2) ** 2 };
}
