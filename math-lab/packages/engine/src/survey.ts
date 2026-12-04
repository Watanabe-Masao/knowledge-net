// 標本調査の実験室（model: survey。stats2-course の issue 691）の計算。画面を持たない純粋関数。
// 町（有限の母集団）は問いごとに種つきで1回だけ作って固定する。理論の値は教材の主張の式に、その町の値を入れて出す：
//   ④-40（単純無作為抽出の包含確率 n/N）・④-54（標本誤差の期待値0・分散 (1−n/N)S²÷n）・④-77（枠の偏りは n によらない）・
//   ④-78（層化）・④-79（等しい大きさの集落。系統抽出は N＝nk のときこの形）・④-80（2段の包含確率）・④-81（値によらない無回答）。
// 選ぶ側（srs・strat・cluster・systematic・twoStage・respond）は種つき乱数だけを使う（守ること 2）。
import { createRandom, normal, sampleWithout, type Random } from "./random";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
export const meanOf = (xs: readonly number[]) => {
  if (!xs.length) throw new Error("meanOf：空の値");
  return sum(xs) / xs.length;
};
/** N−1 で割った分散（④-54 の S²）。1個なら 0 */
export const s2Of = (xs: readonly number[]) => {
  if (xs.length < 2) return 0;
  const m = meanOf(xs);
  return sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1);
};

/** 平均 mu・標準偏差 sd にちょうどそろえた n 個（N−1 で割った標準偏差）。種つき乱数の形を、値だけ合わせる */
export function exactValues(r: Random, n: number, mu: number, sd: number): number[] {
  if (!Number.isInteger(n) || n < 2) throw new Error(`exactValues：n は2以上（${n}）`);
  const z = Array.from({ length: n }, () => normal(r));
  const m = meanOf(z),
    s = Math.sqrt(s2Of(z));
  return z.map((v) => mu + ((v - m) / s) * sd);
}

/** ④-54：非復元の単純無作為抽出の標本平均の分散 (1−n/N)S²÷n */
export function srsVar(values: readonly number[], n: number): number {
  const N = values.length;
  if (!Number.isInteger(n) || n < 1 || n > N) throw new Error(`srsVar：1≦n≦N（${n}・${N}）`);
  return ((1 - n / N) * s2Of(values)) / n;
}

/** 戻さずに n 個を選んだ値（単純無作為抽出） */
export function srs(r: Random, values: readonly number[], n: number): number[] {
  return sampleWithout(r, values, n);
}

/** ④-78：層化の推定量 ΣW_h ȳ_h の分散。strata は層ごとの値、ns は層ごとに選ぶ数 */
export function stratVar(strata: readonly (readonly number[])[], ns: readonly number[]): number {
  const N = sum(strata.map((h) => h.length));
  return sum(
    strata.map((h, i) => {
      const W = h.length / N,
        n = ns[i]!;
      if (!Number.isInteger(n) || n < 1 || n > h.length) throw new Error(`stratVar：層 ${i} は 1≦n_h≦N_h（${n}）`);
      return h.length < 2 ? 0 : W * W * srsVar(h, n);
    }),
  );
}
/** 層化の1回：層ごとに選んだ値 */
export function stratDraw(r: Random, strata: readonly (readonly number[])[], ns: readonly number[]): number[][] {
  return strata.map((h, i) => srs(r, h, ns[i]!));
}
/** 層の割合で重みを付けた平均（④-78）と、そのまま平均した値 */
export function stratEstimates(strata: readonly (readonly number[])[], picked: readonly (readonly number[])[]) {
  const N = sum(strata.map((h) => h.length));
  const weighted = sum(picked.map((p, i) => (strata[i]!.length / N) * meanOf(p)));
  const naive = meanOf(picked.flat());
  return { weighted, naive };
}
/** そのまま平均した値の期待値（層ごとの平均を、選ぶ数の割合で重み付け） */
export function naiveMean(strata: readonly (readonly number[])[], ns: readonly number[]): number {
  const n = sum(ns);
  return sum(strata.map((h, i) => (ns[i]! / n) * meanOf(h)));
}

/** ④-79：等しい大きさの集落から m 個を選んで全部調べるときの分散 (1−m/K)S_b²÷m */
export function clusterVar(clusters: readonly (readonly number[])[], m: number): number {
  const K = clusters.length;
  const M = clusters[0]!.length;
  if (clusters.some((c) => c.length !== M)) throw new Error("clusterVar：集落の大きさは等しい（④-79 の条件）");
  if (!Number.isInteger(m) || m < 1 || m > K) throw new Error(`clusterVar：1≦m≦K（${m}・${K}）`);
  return ((1 - m / K) * s2Of(clusters.map(meanOf))) / m;
}
/** 集落抽出の1回：m 個の集落を選び、要素を全部 */
export function clusterDraw(r: Random, clusters: readonly (readonly number[])[], m: number): number[] {
  return sampleWithout(r, clusters, m).flat();
}

/** 系統抽出：名簿 list から間隔 k、最初を 1〜k 番目から等しい確率で（N＝nk のとき、k 個の開始点を集落とみた集落抽出 m＝1） */
export function systematicGroups(list: readonly number[], k: number): number[][] {
  if (!Number.isInteger(k) || k < 1 || list.length % k !== 0)
    throw new Error(`systematicGroups：N は k で割り切れる（${list.length}・${k}）`);
  return Array.from({ length: k }, (_, s) => list.filter((_, i) => i % k === s));
}
export function systematicDraw(r: Random, list: readonly number[], k: number): number[] {
  return systematicGroups(list, k)[r.int(0, k - 1)]!;
}

/** ④-80：2段の包含確率 (m/K)×(n_k/M_k) */
export function twoStageIncl(K: number, m: number, Mk: number, nk: number): number {
  if (!(Number.isInteger(K) && Number.isInteger(m) && m >= 1 && m <= K))
    throw new Error(`twoStageIncl：1≦m≦K（${m}・${K}）`);
  if (!(Number.isInteger(Mk) && Number.isInteger(nk) && nk >= 1 && nk <= Mk))
    throw new Error(`twoStageIncl：1≦n_k≦M_k（${nk}・${Mk}）`);
  return (m / K) * (nk / Mk);
}
/** 2段の1回：単位の大きさ sizes から m 個を選び、選んだ単位の中で ns[k] 個を選ぶ。選ばれた要素を（単位, 番号）で返す */
export function twoStageDraw(
  r: Random,
  sizes: readonly number[],
  m: number,
  ns: readonly number[],
): [number, number][] {
  const units = sampleWithout(
    r,
    sizes.map((_, k) => k),
    m,
  );
  return units.flatMap((k) =>
    sampleWithout(
      r,
      Array.from({ length: sizes[k]! }, (_, i) => i),
      ns[k]!,
    ).map((i) => [k, i] as [number, number]),
  );
}

/** 選んだ要素（1＝性質あり、0＝なし）が答えるか：性質ありは r1、なしは r0 で互いに独立に。答えた要素だけを返す */
export function respond(r: Random, picked: readonly number[], r1: number, r0: number): number[] {
  if (!(r1 > 0 && r1 <= 1 && r0 > 0 && r0 <= 1))
    throw new Error(`respond：答える確率は 0 より大きく 1 以下（${r1}・${r0}）`);
  return picked.filter((y) => r.next() < (y === 1 ? r1 : r0));
}
/** 答えた中の割合が集まる値（n が大きいとき。④-81 の外れたときの式）p·r1÷(p·r1＋(1−p)·r0) */
export function respondCenter(p: number, r1: number, r0: number): number {
  const d = p * r1 + (1 - p) * r0;
  if (!(d > 0)) throw new Error("respondCenter：答える確率の平均が 0");
  return (p * r1) / d;
}

/** 正規の近似で、中心が bias ずれ、標準誤差 se の推定が、本当の値 ±h に入る確率 */
export function withinProb(bias: number, se: number, h: number, cdf: (z: number) => number): number {
  if (!(se > 0)) return Math.abs(bias) < h ? 1 : 0;
  return cdf((h - bias) / se) - cdf((-h - bias) / se);
}

// ---- 問いごとの町（種つきで1回だけ作る。値は種と設定で決まる） ----

/** A：240 世帯、名簿に載る 180 世帯（平均 15）と載らない 60 世帯（平均 9）。標準偏差はどちらも 4 */
export function townFrame(seed = 691) {
  const r = createRandom(seed);
  const inFrame = exactValues(r, 180, 15, 4),
    outFrame = exactValues(r, 60, 9, 4);
  return { inFrame, outFrame, all: [...inFrame, ...outFrame] };
}
/** B-01：大家族 24 世帯（平均 40・標準偏差 6）とそれ以外 216 世帯（平均 15・標準偏差 4） */
export function townHousehold(seed = 692) {
  const r = createRandom(seed);
  return [exactValues(r, 24, 40, 6), exactValues(r, 216, 15, 4)];
}
/** B-02：東西 120 世帯ずつ。西の平均 12、東の平均 12＋diff、地区の中の標準偏差 2（ずれの形は diff によらず同じ） */
export function townDistricts(diff: number, seed = 693) {
  const r = createRandom(seed);
  const w = exactValues(r, 120, 0, 2),
    e = exactValues(r, 120, 0, 2);
  return [w.map((v) => 12 + v), e.map((v) => 12 + diff + v)];
}
/** C-01：12 の町内会 × 20 世帯。世帯のずれ（標準偏差 4）は町内会にでたらめに振り分け、町内会の傾向 u（標準偏差 1 にそろえた形）を strength 倍して足す */
export function townClusters(strength: number, seed = 694) {
  const r = createRandom(seed);
  const e = exactValues(r, 240, 0, 4);
  const u = exactValues(r, 12, 0, 1);
  return Array.from({ length: 12 }, (_, k) => e.slice(k * 20, k * 20 + 20).map((v) => 15 + strength * u[k]! + v));
}
/** C-02：48 班 × 5 世帯。班長（班の先頭）は lead 千円多い。order＝"group"（班ごと）か "kana"（五十音順：決まった並べ替え） */
export function townRoster(order: "group" | "kana", lead = 6, seed = 695) {
  const r = createRandom(seed);
  const e = exactValues(r, 240, 0, 3);
  const group = e.map((v, i) => 15 + v + (i % 5 === 0 ? lead : 0));
  if (order === "group") return group;
  return shuffle2(createRandom(seed + 1), group);
}
const shuffle2 = (r: Random, xs: readonly number[]) => sampleWithout(r, xs, xs.length);
/** D：校区の世帯の数 */
export const SCHOOL_SIZES = [30, 60, 60, 90] as const;
