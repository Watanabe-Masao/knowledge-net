// 事象と確率の実験室（model: prob。stats2-course の issue 680）の計算。画面を持たない純粋関数。
// 理論の値は教材の主張の式から出す：④-69（同様に確からしいとき P(A)＝|A|÷|Ω|）・④-32（加法定理）・④-70（少なくとも1回）・
//   ④-71（確率が正の排反な事象は独立でない）・④-23（ベイズ）・④-34（全確率）・④-72（戻さずに取っても k 回目が赤の確率は r÷(r＋b)）。
// 起こす側（roll・markovDays・urnOrder）は種つき乱数だけを使う（守ること 2）。
import type { Random } from "./random";
import { shuffle } from "./random";

export const DIE: readonly number[] = [1, 2, 3, 4, 5, 6];

/** さいころを1回振る（1〜6 が同じ確率） */
export function rollDie(r: Random): number {
  return 1 + Math.floor(r.next() * 6);
}

/** 2つのさいころの和ごとの組の数（index＝和。0・1 は 0）。全部で 36 組 */
export function pairSumWays(): number[] {
  const w = new Array<number>(13).fill(0);
  for (const a of DIE) for (const b of DIE) w[a + b]! += 1;
  return w;
}

/** ④-69：同様に確からしい有限の標本空間で、事象 A の確率＝A に入る根元事象の数÷全部の数 */
export function classical(omega: readonly number[], inA: (x: number) => boolean): number {
  if (omega.length === 0) throw new Error("classical：標本空間が空");
  return omega.filter(inA).length / omega.length;
}

/** さいころの事象の組 A・B の数え上げ（独立かは整数でちょうど判定する：|A∩B|×6＝|A|×|B|） */
export function dieEvents(inA: (x: number) => boolean, inB: (x: number) => boolean) {
  const a = DIE.filter(inA).length,
    b = DIE.filter(inB).length,
    ab = DIE.filter((x) => inA(x) && inB(x)).length,
    aob = DIE.filter((x) => inA(x) || inB(x)).length;
  return {
    pA: a / 6,
    pB: b / 6,
    pAB: ab / 6,
    pAorB: aob / 6,
    /** ④-32：P(A)＋P(B)−P(A∩B)（数え上げの pAorB と同じになる） */
    addition: (a + b - ab) / 6,
    exclusive: ab === 0,
    independent: ab * 6 === a * b,
  };
}

/** ④-70：確率 p の試行を独立に n 回。少なくとも1回起きる確率 1−(1−p)ⁿ */
export function atLeastOnce(p: number, n: number): number {
  if (!(p >= 0 && p <= 1)) throw new Error(`atLeastOnce：p は 0〜1（${p}）`);
  if (!Number.isInteger(n) || n < 1) throw new Error(`atLeastOnce：n は1以上の整数（${n}）`);
  return 1 - (1 - p) ** n;
}

/** 雨が続きやすい（2状態のマルコフ連鎖）：どの日も雨の確率 pi のまま、前の日が雨なら stay。前の日が晴れのときの雨の確率 */
export function markovDry(pi: number, stay: number): number {
  if (!(pi > 0 && pi < 1)) throw new Error(`markovDry：pi は 0 と 1 の間（${pi}）`);
  if (!(stay >= 0 && stay <= 1)) throw new Error(`markovDry：stay は 0〜1（${stay}）`);
  const q = (pi * (1 - stay)) / (1 - pi);
  if (q > 1 + 1e-12) throw new Error(`markovDry：この pi と stay では、晴れの次の雨の確率が 1 を超える（${q}）`);
  return Math.min(1, q);
}

/** 雨が続きやすいとき、n 日のうち少なくとも1日雨の確率（1日目は pi、そのあとは前の日で決まる） */
export function markovAtLeastOnce(pi: number, stay: number, n: number): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`markovAtLeastOnce：n は1以上の整数（${n}）`);
  const q = markovDry(pi, stay);
  return 1 - (1 - pi) * (1 - q) ** (n - 1);
}

/** 雨が続きやすい n 日を起こす（true＝雨）。1日目は pi で、そのあとは前の日が雨なら stay、晴れなら markovDry */
export function markovDays(r: Random, n: number, pi: number, stay: number): boolean[] {
  const q = markovDry(pi, stay);
  const out: boolean[] = [];
  for (let i = 0; i < n; i++) out.push(r.next() < (i === 0 ? pi : out[i - 1] ? stay : q));
  return out;
}

/** ④-23（ベイズ）：P(A)＝prior、P(B｜A)＝hit、P(B｜Aでない)＝false のとき P(A｜B) */
export function posterior(prior: number, hit: number, other: number): number {
  for (const [k, v] of [
    ["prior", prior],
    ["hit", hit],
    ["other", other],
  ] as const)
    if (!(v >= 0 && v <= 1)) throw new Error(`posterior：${k} は 0〜1（${v}）`);
  const b = prior * hit + (1 - prior) * other;
  if (b === 0) throw new Error("posterior：P(B)＝0 なので条件付き確率は決まらない");
  return (prior * hit) / b;
}

/** 赤 red 個・青 blue 個の袋から全部を戻さずに取る順（true＝赤）。どの並べ方も同じ確率 */
export function urnOrder(r: Random, red: number, blue: number): boolean[] {
  return shuffle(r, [...new Array<boolean>(red).fill(true), ...new Array<boolean>(blue).fill(false)]);
}

/** ④-72：戻さずに取るとき、k 回目が赤の確率（k によらない） */
export function urnKthRed(red: number, blue: number, k: number): number {
  if (!Number.isInteger(red) || red < 0 || !Number.isInteger(blue) || blue < 0 || red + blue < 1)
    throw new Error(`urnKthRed：赤・青は0個以上の整数で、合わせて1個以上（${red}・${blue}）`);
  if (!Number.isInteger(k) || k < 1 || k > red + blue) throw new Error(`urnKthRed：k は 1〜${red + blue}（${k}）`);
  return red / (red + blue);
}

/** 1回目の色を知ったときの、2回目が赤の確率（条件付き確率） */
export function urnSecondRedGiven(red: number, blue: number, firstRed: boolean): number {
  if (red + blue < 2) throw new Error("urnSecondRedGiven：玉が2個以上いる");
  if (firstRed && red < 1) throw new Error("urnSecondRedGiven：赤がないのに1回目を赤とした");
  if (!firstRed && blue < 1) throw new Error("urnSecondRedGiven：青がないのに1回目を青とした");
  return (red - (firstRed ? 1 : 0)) / (red + blue - 1);
}

/** 二項分布 B(n, p) で X≦k の確率（対数で足す。n が何万でもあふれない）。「割合が誤答の側に見える」頻度の文に使う */
export function binomCdf(n: number, p: number, k: number): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`binomCdf：n は1以上の整数（${n}）`);
  if (!(p >= 0 && p <= 1)) throw new Error(`binomCdf：p は 0〜1（${p}）`);
  if (k < 0) return 0;
  if (k >= n) return 1;
  if (p === 0) return 1;
  if (p === 1) return 0;
  const lq = Math.log(1 - p),
    lr = Math.log(p / (1 - p));
  let lp = n * lq,
    sum = 0;
  for (let j = 0; j <= Math.floor(k); j++) {
    if (j > 0) lp += Math.log((n - j + 1) / j) + lr;
    sum += Math.exp(lp);
  }
  return Math.min(1, sum);
}

/** 逆算（応用）：独立に確率 p で起きる試行で、少なくとも1回起きる確率が target 以上になる、いちばん少ない回数。届かなければ undefined */
export function minTrials(p: number, target: number, max = 10000): number | undefined {
  if (!(p >= 0 && p <= 1)) throw new Error(`minTrials：p は 0〜1（${p}）`);
  if (!(target > 0 && target < 1)) throw new Error(`minTrials：target は 0 と 1 の間（${target}）`);
  for (let n = 1; n <= max; n++) if (atLeastOnce(p, n) >= target - 1e-12) return n;
  return undefined;
}

/** 逆算（応用）：続きやすい連鎖（markovDays と同じ）で、少なくとも1回起きる確率が target 以上になる、いちばん少ない回数 */
export function markovMinTrials(pi: number, stay: number, target: number, max = 10000): number | undefined {
  if (!(target > 0 && target < 1)) throw new Error(`markovMinTrials：target は 0 と 1 の間（${target}）`);
  for (let n = 1; n <= max; n++) if (markovAtLeastOnce(pi, stay, n) >= target - 1e-12) return n;
  return undefined;
}

/** 二項分布 B(n, p) で X≧k の確率（上の値の確率を直接足す。1−累積で出すと、小さい値が桁落ちで消える。docs/rollout.md 6） */
export function binomSf(n: number, p: number, k: number): number {
  if (!Number.isInteger(n) || n < 1) throw new Error(`binomSf：n は1以上の整数（${n}）`);
  if (!(p >= 0 && p <= 1)) throw new Error(`binomSf：p は 0〜1（${p}）`);
  const k0 = Math.ceil(k);
  if (k0 <= 0) return 1;
  if (k0 > n) return 0;
  if (p === 0) return 0;
  if (p === 1) return 1;
  const lr = Math.log(p / (1 - p));
  let lp = n * Math.log(1 - p); // j＝0 の対数の確率
  for (let j = 1; j <= k0; j++) lp += Math.log((n - j + 1) / j) + lr; // j＝k0 まで進める
  let sum = 0;
  for (let j = k0; j <= n; j++) {
    if (j > k0) lp += Math.log((n - j + 1) / j) + lr;
    sum += Math.exp(lp);
  }
  return Math.min(1, sum);
}
