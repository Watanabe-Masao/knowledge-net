// カイ二乗検定の実験室（model: chisq。stats2-course の issue 688）の計算。画面を持たない純粋関数。
// 理論の値は教材の主張から出す：④-74（独立で同じ確率なら Σ(O−E)²÷E の期待値は k−1）・④-75（2×2 の表では z²）・
// ④-76（度数を c 倍すると c 倍）・④-28b/28c（自由度 k−1・(r−1)(c−1) の χ² 分布で近似）。
// 起こす側（drawGof・drawTable）は種つき乱数だけを使う（守ること 2）。
import type { Random } from "./random";
import { incGamma, lnGamma } from "./dists";
import { normalCdf } from "./lab";

/** Σ(O−E)²÷E。期待度数はどれも正（0 の欄があると割れないので止める） */
export function chiStat(obs: readonly number[], exp: readonly number[]): number {
  if (obs.length !== exp.length || obs.length < 2)
    throw new Error("chiStat：区分は2つ以上で、観測と期待の数をそろえる");
  if (exp.some((e) => !(e > 0))) throw new Error(`chiStat：期待度数はどれも正（${exp.join(", ")}）`);
  return obs.reduce((s, o, i) => s + (o - exp[i]!) ** 2 / exp[i]!, 0);
}

/** 適合度：総数 n と H₀ の割合から期待度数 n·pᵢ */
export function gofExpected(n: number, probs: readonly number[]): number[] {
  if (!(n > 0)) throw new Error(`gofExpected：n は正（${n}）`);
  if (probs.some((p) => !(p > 0)) || Math.abs(probs.reduce((a, b) => a + b, 0) - 1) > 1e-9)
    throw new Error(`gofExpected：割合はどれも正で和が 1（${probs.join(", ")}）`);
  return probs.map((p) => n * p);
}

/** クロス集計表の期待度数 行の合計×列の合計÷総数。行か列の合計に 0 があると期待度数が 0 になるので null（計算できない） */
export function tableExpected(t: readonly (readonly number[])[]): number[][] | null {
  const rows = t.map((r) => r.reduce((a, b) => a + b, 0));
  const cols = t[0]!.map((_, j) => t.reduce((a, r) => a + r[j]!, 0));
  const n = rows.reduce((a, b) => a + b, 0);
  if (rows.some((x) => x <= 0) || cols.some((x) => x <= 0)) return null;
  return t.map((_, i) => cols.map((c) => (rows[i]! * c) / n));
}

/** クロス集計表の Σ(O−E)²÷E。計算できない表（行か列の合計が 0）は null */
export function chiTable(t: readonly (readonly number[])[]): number | null {
  if (t.length < 2 || t[0]!.length < 2 || t.some((r) => r.length !== t[0]!.length))
    throw new Error("chiTable：表は2行2列以上で、どの行も同じ列の数");
  if (t.some((r) => r.some((x) => !(x >= 0)))) throw new Error("chiTable：度数は0以上");
  const e = tableExpected(t);
  if (!e) return null;
  return chiStat(t.flat(), e.flat());
}

/** ④-75 の z：2つの行の1列目の割合の差（行1−行2）を、合わせた割合で標準化。合わせた割合が 0 か 1 なら null */
export function zTwoProp(a1: number, n1: number, a2: number, n2: number): number | null {
  if (!(n1 > 0 && n2 > 0) || a1 < 0 || a2 < 0 || a1 > n1 || a2 > n2)
    throw new Error(`zTwoProp：0≦a≦n、n は正（${a1}/${n1}・${a2}/${n2}）`);
  const p = (a1 + a2) / (n1 + n2);
  if (p === 0 || p === 1) return null;
  return (a1 / n1 - a2 / n2) / Math.sqrt(p * (1 - p) * (1 / n1 + 1 / n2));
}

/** χ²(df) の上側確率 P(X≧x) */
export function chi2Sf(x: number, df: number): number {
  if (!(df > 0)) throw new Error(`chi2Sf：df は正（${df}）`);
  if (x <= 0) return 1;
  return 1 - incGamma(df / 2, x / 2);
}

/** χ²(df) の密度（観察で重ねる理論の線） */
export function chi2Pdf(x: number, df: number): number {
  if (x <= 0) return df === 2 ? 0.5 : df < 2 ? Infinity : 0;
  const k = df / 2;
  return Math.exp((k - 1) * Math.log(x) - x / 2 - k * Math.LN2 - lnGamma(k));
}
/** 区分を1つ選ぶ（割合 probs で） */
const pick = (r: Random, probs: readonly number[]): number => {
  const u = r.next();
  let c = 0;
  for (let i = 0; i < probs.length; i++) {
    c += probs[i]!;
    if (u < c) return i;
  }
  return probs.length - 1;
};

/** 適合度の1回の調べ：n 人を家族の大きさ m で分け、家族ごとに1つ区分を選び、家族の m 人がみな同じ区分に入る（m＝1 なら独立）。
 *  反例（家族）でも、どの区分に入る割合も probs のまま（家族の選び方が probs なので）。n は m で割り切れる */
export function drawGof(r: Random, n: number, probs: readonly number[], m = 1): number[] {
  if (!Number.isInteger(m) || m < 1 || n % m !== 0)
    throw new Error(`drawGof：家族の大きさ m は n を割り切る正の整数（${n}・${m}）`);
  const out = probs.map(() => 0);
  for (let f = 0; f < n / m; f++) out[pick(r, probs)]! += m;
  return out;
}

/** クロス集計表の1回の調べ：行ごとに人数 rowsN を取り、どの行でも同じ列の割合 probs で答える（同質性の H₀） */
export function drawTable(r: Random, rowsN: readonly number[], probs: readonly number[]): number[][] {
  return rowsN.map((n) => drawGof(r, n, probs));
}

/** 適合度の Σ(O−E)²÷E の期待値。独立なら ④-74 で k−1。家族の大きさ m なら m(k−1)（度数が m 倍の多項分布になる） */
export function gofMean(k: number, m = 1): number {
  return m * (k - 1);
}

/** χ²(df) の上側 alpha の点（二分法。3.841・5.991・11.070 など） */
export function chi2Crit(df: number, alpha = 0.05): number {
  if (!(alpha > 0 && alpha < 1)) throw new Error(`chi2Crit：alpha は 0 と 1 の間（${alpha}）`);
  let lo = 0,
    hi = df + 20 * Math.sqrt(2 * df) + 20;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (chi2Sf(mid, df) > alpha) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** 適合度の Σ(O−E)²÷E の分散（独立なら多項分布からちょうど：2(k−1)＋(Σ1/pᵢ−k²−2k＋2)÷n。家族の大きさ m なら、家族の数 n/m の値を m² 倍） */
export function gofVar(n: number, probs: readonly number[], m = 1): number {
  const k = probs.length,
    nf = n / m;
  if (!Number.isInteger(nf) || nf < 1) throw new Error(`gofVar：家族の大きさ m は n を割り切る（${n}・${m}）`);
  const inv = probs.reduce((t, p) => t + 1 / p, 0);
  return m * m * (2 * (k - 1) + (inv - k * k - 2 * k + 2) / nf);
}

/** 割合の差の z 検定（両側）の検出力の正規の近似：本当の割合 p1・p2、1群 n 人ずつ。
 *  差の推定量の SD √((p1(1−p1)＋p2(1−p2))÷n) で標準化した差 d÷SD が、境目 zc を超える確率（教科書の近似。0.2 と 0.35、80 人で約 0.577、起こすと約 0.576） */
export function powerTwoProp(p1: number, p2: number, n: number, zc = 1.959963984540054): number {
  if (!(p1 > 0 && p1 < 1 && p2 > 0 && p2 < 1 && n > 0))
    throw new Error(`powerTwoProp：0＜p＜1、n＞0（${p1}・${p2}・${n}）`);
  const m = Math.abs(p1 - p2) / Math.sqrt((p1 * (1 - p1) + p2 * (1 - p2)) / n);
  return normalCdf(m - zc) + normalCdf(-m - zc);
}

/** 区分の確率がどれも 1/k のとき、Σ(O−E)²÷E≧x になるちょうどの確率（多項分布を数え上げる。近似でない）。
 *  Σ(O−E)²÷E＝(k·ΣO²−n²)÷n なので、ΣO² の分布を区分ごとに足して作る（状態：使った数・ΣO²） */
export function gofSfExact(n: number, k: number, x: number): number {
  if (!Number.isInteger(n) || n < 1 || !Number.isInteger(k) || k < 2 || n > 120)
    throw new Error(`gofSfExact：n は 1〜120、k は2以上の整数（${n}・${k}）`);
  const S = n * n;
  const lf = [0];
  for (let i = 1; i <= n; i++) lf.push(lf[i - 1]! + Math.log(i));
  const W = S + 1;
  let cur = new Float64Array((n + 1) * W);
  cur[0] = 1; // 使った数 0・ΣO² 0
  for (let c = 0; c < k; c++) {
    const nxt = new Float64Array((n + 1) * W);
    for (let used = 0; used <= n; used++)
      for (let s = 0; s <= S; s++) {
        const v = cur[used * W + s]!;
        if (v === 0) continue;
        const rest = c === k - 1 ? [n - used] : Array.from({ length: n - used + 1 }, (_, o) => o);
        for (const o of rest) {
          const s2 = s + o * o;
          if (s2 > S) break;
          nxt[(used + o) * W + s2]! += v * Math.exp(-lf[o]!);
        }
      }
    cur = nxt;
  }
  const scale = Math.exp(lf[n]! - n * Math.log(k));
  let p = 0;
  for (let s = 0; s <= S; s++) {
    const v = cur[n * W + s]!;
    if (v > 0 && (k * s - n * n) / n >= x - 1e-9) p += v * scale;
  }
  return Math.min(1, p);
}
