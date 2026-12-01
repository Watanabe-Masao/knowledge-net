// 件数の実験（ポアソン分布の実験室。stats2-course の issue 609。渡辺さん 2026-12-02）：
// 1時間を n 個の小さな区切りに分け、区切りごとに「起きる」を種つきで起こし、その1時間の件数を数える。
// 何時間分もくり返して、件数ごとの時間の数を棒に積む。区切りを細かくすると、件数の分布は二項分布 B(n, λ/n) からポアソン分布 Po(λ) に移る。
// 画面を持たない純粋関数。
import { lnFact } from "./lab";
import type { Random } from "./random";

/** 件数の起き方。
 *  slots：割合 λ が一定で、区切りどうし独立（ポアソン過程を n 個の区切りで近づけたもの）。
 *  schedule：割合が時刻で決まる（1日の時間ごとの割合 rates を順にくり返す）。区切りどうしは独立のまま。反例：割合が一定でない。
 *  streak：1件起きると次の区切りも起きやすい（前の区切りで起きたら carry の分だけ起きやすく、起きなかったら下がる。
 *    区切りの起きる確率は全体で λ/n のまま）。区切りが細かいと続く1件はほぼ同じ瞬間に来るので、極限では「1件ずつ」を崩す形に近い（④ の監査 2026-12-02）。
 *  excite：ふだんの割合は lo。1件起きると、その後 m 個の区切りのあいだ割合が hi に上がる（1件起きるたびに数え直す）。つながる時間を実時間で決めるので、
 *    同じ瞬間に2件は起きない（1件ずつ）まま、近い時間の件数どうしがつながる。反例：互いに独立でない。
 *    1時間の始めは、前の1時間を回して捨てた状態から測る（平均の割合がそろった状態。時間どうしは独立に起こす） */
export type CountProc =
  | { kind: "slots"; lam: number; n: number }
  | { kind: "schedule"; rates: number[]; n: number }
  | { kind: "streak"; lam: number; n: number; carry: number }
  | { kind: "excite"; lo: number; hi: number; m: number; n: number };

/** 起き方の母数が範囲の中か（外なら理由） */
export function checkCount(p: CountProc): string | undefined {
  if (!Number.isInteger(p.n) || p.n < 1) return "区切りの数 n は1以上の整数";
  const lams = p.kind === "schedule" ? p.rates : p.kind === "excite" ? [p.lo, p.hi] : [p.lam];
  if (lams.length === 0) return "時間ごとの割合が1つもない";
  for (const l of lams) {
    if (!(l > 0) || !Number.isFinite(l)) return "1時間あたりの平均件数は0より大きい";
    if (l >= p.n) return "区切りごとの確率 λ/n が1以上になる（区切りを細かくする）";
  }
  if (p.kind === "streak" && !(p.carry >= 0 && p.carry < 1)) return "続きやすさ carry は0以上1未満";
  if (p.kind === "excite" && (!Number.isInteger(p.m) || p.m < 1 || p.m >= p.n))
    return "割合が上がる区切りの数 m は1以上 n 未満の整数";
  return undefined;
}

function must(p: CountProc) {
  const why = checkCount(p);
  if (why) throw new Error(`件数の起き方が範囲の外：${why}`);
}

/** その時間（1日の中の何時間目か）の1時間あたりの平均件数 */
export function rateAt(p: CountProc, hour: number): number {
  if (p.kind === "excite") return exciteMean(p);
  if (p.kind !== "schedule") return p.lam;
  const L = p.rates.length;
  return p.rates[((hour % L) + L) % L]!;
}

/** 1時間分の件数を種つきで起こす。hour は1日の中の何時間目か（schedule の割合を決める。ほかの起き方では使わない） */
export function countHour(rng: Random, p: CountProc, hour = 0): number {
  must(p);
  if (p.kind === "excite") {
    // 前の1時間を回して捨て（状態だけ持ち越す）、次の1時間を数える
    let left = 0,
      c = 0;
    for (let i = 0; i < 2 * p.n; i++) {
      const on = rng.next() < (left > 0 ? p.hi : p.lo) / p.n;
      if (left > 0) left--;
      if (on) {
        left = p.m;
        if (i >= p.n) c++;
      }
    }
    return c;
  }
  const q = rateAt(p, hour) / p.n;
  let c = 0;
  if (p.kind !== "streak") {
    for (let i = 0; i < p.n; i++) if (rng.next() < q) c++;
    return c;
  }
  // 続きやすい起き方：前の区切りで起きたら q＋carry(1−q)、起きなかったら q(1−carry)。こうすると起きる確率は全体で q のまま（定常）。
  // 1時間の始めは定常（確率 q）から始める（時間どうしは独立）
  const up = q + p.carry * (1 - q),
    down = q * (1 - p.carry);
  let prev = rng.next() < q;
  if (prev) c++;
  for (let i = 1; i < p.n; i++) {
    prev = rng.next() < (prev ? up : down);
    if (prev) c++;
  }
  return c;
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

/** 続きやすい起き方の1時間の件数の確率（k＝0〜kmax）。区切りを1つずつ進め、(件数, 前の区切りで起きたか) の確率を持つ */
function streakPmf(n: number, q: number, carry: number, kmax: number): number[] {
  const up = q + carry * (1 - q),
    down = q * (1 - carry);
  // on[k]：ここまでの件数が k で、いまの区切りで起きた確率。off[k]：起きなかった確率。kmax を超えた分は捨てる（表に出さない）
  let on = new Array<number>(kmax + 1).fill(0),
    off = new Array<number>(kmax + 1).fill(0);
  if (kmax >= 1) on[1] = q;
  off[0] = 1 - q;
  for (let i = 1; i < n; i++) {
    const non = new Array<number>(kmax + 1).fill(0),
      noff = new Array<number>(kmax + 1).fill(0);
    for (let k = 0; k <= kmax; k++) {
      const a = on[k]!,
        b = off[k]!;
      if (a === 0 && b === 0) continue;
      noff[k]! += a * (1 - up) + b * (1 - down);
      if (k + 1 <= kmax) non[k + 1]! += a * up + b * down;
    }
    on = non;
    off = noff;
  }
  return on.map((a, k) => a + off[k]!);
}

/** その時間（hour）の件数の理論の確率（k＝0〜kmax） */
export function countPmfAt(p: CountProc, hour: number, kmax: number): number[] {
  must(p);
  if (p.kind === "excite") return excitePmf(p, kmax);
  const q = rateAt(p, hour) / p.n;
  return p.kind === "streak" ? streakPmf(p.n, q, p.carry, kmax) : binomPmfLog(p.n, q, kmax);
}

/** 時間をまとめて数えたときの理論の確率（k＝0〜kmax）。schedule は1日の時間の確率の平均（割合の違う時間の混合） */
export function countPmf(p: CountProc, kmax: number): number[] {
  if (p.kind !== "schedule") return countPmfAt(p, 0, kmax);
  const L = p.rates.length;
  const sum = new Array<number>(kmax + 1).fill(0);
  for (let h = 0; h < L; h++) countPmfAt(p, h, kmax).forEach((x, k) => (sum[k]! += x / L));
  return sum;
}

/** その時間（hour）の件数の理論の平均と分散。
 *  slots・schedule：B(n, q) で平均 nq、分散 nq(1−q)（n→∞ で λ）。
 *  streak：平均 nq、分散 nq(1−q)·{1＋2Σ_{j=1}^{n−1}(1−j/n)ρ^j}（ρ＝carry は隣の区切りの相関。n が大きいと約 (1＋ρ)/(1−ρ) 倍） */
export function countMomentsAt(p: CountProc, hour: number): { mean: number; variance: number } {
  must(p);
  if (p.kind === "excite") {
    // 確率から数える（裾は 0 件の確率に比べて十分小さい所まで）
    const pm = excitePmf(p, EXCITE_KMAX);
    const mean = pm.reduce((a, x, k) => a + k * x, 0);
    return { mean, variance: pm.reduce((a, x, k) => a + k * k * x, 0) - mean * mean };
  }
  const q = rateAt(p, hour) / p.n,
    base = p.n * q * (1 - q);
  if (p.kind !== "streak") return { mean: p.n * q, variance: base };
  let f = 1,
    r = 1;
  for (let j = 1; j < p.n; j++) {
    r *= p.carry;
    if (r < 1e-16) break;
    f += 2 * (1 - j / p.n) * r;
  }
  return { mean: p.n * q, variance: base * f };
}

/** 時間をまとめて数えたときの理論の平均と分散。schedule は 分散＝時間の中の分散の平均＋時間ごとの平均のばらつき */
export function countMoments(p: CountProc): { mean: number; variance: number } {
  if (p.kind !== "schedule") return countMomentsAt(p, 0);
  const L = p.rates.length;
  const ms = Array.from({ length: L }, (_, h) => countMomentsAt(p, h));
  const mean = ms.reduce((a, m) => a + m.mean, 0) / L;
  const within = ms.reduce((a, m) => a + m.variance, 0) / L;
  const between = ms.reduce((a, m) => a + (m.mean - mean) ** 2, 0) / L;
  return { mean, variance: within + between };
}

const EXCITE_KMAX = 80;

/** つながる起き方の、割合がそろった状態での1区切りあたりの起きる確率から求めた1時間の平均件数（状態の定常分布から） */
function exciteMean(p: Extract<CountProc, { kind: "excite" }>): number {
  const st = exciteStationary(p);
  const lo = p.lo / p.n,
    hi = p.hi / p.n;
  return p.n * st.reduce((a, w, j) => a + w * (j > 0 ? hi : lo), 0);
}

/** 状態 j（割合が上がっている残りの区切りの数。0 はふだん）の定常分布。前の1時間を回した状態の近似ではなく、長く回した極限 */
function exciteStationary(p: Extract<CountProc, { kind: "excite" }>): number[] {
  let w = new Array<number>(p.m + 1).fill(0);
  w[0] = 1;
  for (let it = 0; it < 20 * p.n; it++) {
    const nw = stepState(p, w);
    let d = 0;
    for (let j = 0; j <= p.m; j++) d += Math.abs(nw[j]! - w[j]!);
    w = nw;
    if (d < 1e-13) break;
  }
  return w;
}

/** 状態の分布を1区切り進める（起きたら残り m、起きなければ1つ減る） */
function stepState(p: Extract<CountProc, { kind: "excite" }>, w: number[]): number[] {
  const lo = p.lo / p.n,
    hi = p.hi / p.n;
  const nw = new Array<number>(p.m + 1).fill(0);
  for (let j = 0; j <= p.m; j++) {
    const r = j > 0 ? hi : lo;
    nw[p.m]! += w[j]! * r;
    nw[Math.max(0, j - 1)]! += w[j]! * (1 - r);
  }
  return nw;
}

const excCache = new Map<string, number[]>();
/** つながる起き方の1時間の件数の確率（k＝0〜kmax）。前の1時間を回して捨てた状態（countHour と同じ）から、(件数, 状態) を区切りごとに進める */
function excitePmf(p: Extract<CountProc, { kind: "excite" }>, kmax: number): number[] {
  const key = `${p.lo},${p.hi},${p.m},${p.n},${kmax}`;
  const hit = excCache.get(key);
  if (hit) return hit;
  const lo = p.lo / p.n,
    hi = p.hi / p.n;
  // 前の1時間：状態だけを進める（始めはふだんの状態）
  let w = new Array<number>(p.m + 1).fill(0);
  w[0] = 1;
  for (let i = 0; i < p.n; i++) w = stepState(p, w);
  // 次の1時間：f[k][j]＝件数 k・状態 j の確率
  let f = Array.from({ length: kmax + 1 }, (_, k) => (k === 0 ? [...w] : new Array<number>(p.m + 1).fill(0)));
  for (let i = 0; i < p.n; i++) {
    const g = Array.from({ length: kmax + 1 }, () => new Array<number>(p.m + 1).fill(0));
    for (let k = 0; k <= kmax; k++) {
      const row = f[k]!;
      for (let j = 0; j <= p.m; j++) {
        const x = row[j]!;
        if (x === 0) continue;
        const r = j > 0 ? hi : lo;
        if (k + 1 <= kmax) g[k + 1]![p.m]! += x * r;
        g[k]![Math.max(0, j - 1)]! += x * (1 - r);
      }
    }
    f = g;
  }
  const out = f.map((row) => row.reduce((a, x) => a + x, 0));
  excCache.set(key, out);
  return out;
}

/** H 回のうち、確率 p の目が出た回数 Np と、確率 q の目が出た回数 Nq（同じ H 回の多項分布）で、Nq が Np を上回る確率 P(Nq ＞ Np)（引き分けは含めない）。
 *  「いちばん高い棒が、理論の頂（確率 p の件数）から隣（確率 q）にずれる」ことの、正確な確率の目安（ほかの件数が追い越すことは含めない）。
 *  Np＋Nq＝M は B(H, p＋q)、M を決めると Nq は B(M, q÷(p＋q))。H が大きいときは計算を打ち切り、undefined を返す（画面は数を出さない） */
export function aheadProb(H: number, p: number, q: number, maxH = 4000): number | undefined {
  if (!Number.isInteger(H) || H < 1) throw new Error(`aheadProb：回数 H は1以上の整数（${H}）`);
  if (!(p > 0 && q > 0 && p + q <= 1)) throw new Error("aheadProb：p・q は正で、和は1以下");
  if (H > maxH) return undefined;
  const s = p + q,
    r = q / s;
  const lnB = (n: number, k: number, x: number) =>
    lnFact(n) - lnFact(k) - lnFact(n - k) + (k ? k * Math.log(x) : 0) + (n - k ? (n - k) * Math.log1p(-x) : 0);
  let total = 0;
  for (let M = 0; M <= H; M++) {
    const pm = s === 1 ? (M === H ? 1 : 0) : Math.exp(lnB(H, M, s));
    if (pm < 1e-15) continue;
    // P(Nq ＞ M/2 | M)
    let tail = 0;
    for (let k = Math.floor(M / 2) + 1; k <= M; k++) tail += Math.exp(lnB(M, k, r));
    total += pm * tail;
  }
  return Math.min(1, total);
}
