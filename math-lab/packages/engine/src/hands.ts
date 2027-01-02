// 体験ノート（ハンズオン）の計算（stats2-course の issue 1085）。画面を持たない純粋関数。
import { dataMean, dataMedian } from "./describe";
import { createRandom, sampleWithout } from "./random";
import { modelPmf } from "./lab";
import { fitLine } from "./scatter";

export type TurnedLine = {
  /** 傾き・切片（平均の点を通るので、切片は ȳ−傾き×x̄） */
  m: number;
  c: number;
  mx: number;
  my: number;
  /** 各点の縦のずれ（y−線の高さ）と、その2乗の和 */
  dev: number[];
  sum: number;
  /** 線がぴったり通る点の数 */
  hit: number;
  /** 2乗の和がいちばん小さい傾き */
  best: number;
};

/** 平均の点を軸に回した直線（傾き m）の、縦のずれとその2乗の和。どの傾きでも、2乗の和がいちばん小さい高さは平均の点を通るときなので、
 *  傾きだけを動かして最小二乗の直線にたどり着ける */
export function turnedLine(x: number[], y: number[], m: number): TurnedLine {
  const mx = dataMean(x),
    my = dataMean(y);
  const c = my - m * mx;
  const dev = x.map((v, i) => y[i]! - (c + m * v));
  return {
    m,
    c,
    mx,
    my,
    dev,
    sum: dev.reduce((s, e) => s + e * e, 0),
    hit: dev.filter((e) => Math.abs(e) < 1e-9).length,
    best: fitLine(x, y).b,
  };
}

/** 度数：start から幅 w の階級（以上・未満）に分けて数える。end より大きい所に始まる階級は作らない */
export function binCounts(xs: number[], w: number, start: number, end: number): { from: number; n: number }[] {
  if (!(w > 0)) throw new Error("binCounts：幅は正");
  const out: { from: number; n: number }[] = [];
  for (let i = 0; start + i * w < end; i++) {
    const from = start + i * w;
    out.push({ from, n: xs.filter((x) => x >= from && x < from + w).length });
  }
  return out;
}

/** 偏差の積（組ごと）と、その平均（データの共分散。n で割る） */
export function crossDev(x: number[], y: number[]): { mx: number; my: number; prod: number[]; cov: number } {
  const mx = dataMean(x),
    my = dataMean(y);
  const prod = x.map((v, i) => (v - mx) * (y[i]! - my));
  return { mx, my, prod, cov: dataMean(prod) };
}

/** 後方移動平均（幅 m）。先頭は m 番目の時点の値。sway は、隣り合う平均の差の大きさの平均（線が1期で動く大きさ） */
export function trailing(y: number[], m: number): { ma: number[]; sway: number } {
  if (!(Number.isInteger(m) && m >= 1 && m < y.length)) throw new Error("trailing：幅は1以上、記録の長さ未満の整数");
  const ma = y.slice(m - 1).map((_, i) => dataMean(y.slice(i, i + m)));
  return { ma, sway: dataMean(ma.slice(1).map((v, i) => Math.abs(v - ma[i]!))) };
}

/** 直線 y＝c＋m x の、縦のずれ（y−線の高さ）の和 total と、2乗の和 sum。平均の点 (mx, my) も返す */
export function fitErrors(x: number[], y: number[], m: number, c: number) {
  const dev = x.map((v, i) => y[i]! - (c + m * v));
  return {
    c,
    mx: dataMean(x),
    my: dataMean(y),
    dev,
    total: dev.reduce((a, e) => a + e, 0),
    sum: dev.reduce((a, e) => a + e * e, 0),
  };
}

/** 最小二乗の直線の見込み（四捨五入）に add を足した数を用意したとき、足りなかった日の数 short と、余った数の合計 left */
export function stockByLine(x: number[], y: number[], add: number): { ready: number[]; short: number; left: number } {
  const { a, b } = fitLine(x, y);
  const ready = x.map((v) => Math.floor(a + b * v + 0.5 + 1e-9) + add);
  return {
    ready,
    short: y.filter((v, i) => v > ready[i]!).length,
    left: y.reduce((t, v, i) => t + Math.max(0, ready[i]! - v), 0),
  };
}

/** 2つの集まり（each の人数・平均）でできた母集団。値は平均の両側に spread まで等間隔に並べる（平均がちょうど合う） */
export function twoGroups(groups: { n: number; mean: number }[], spread: number): number[][] {
  return groups.map((g) => Array.from({ length: g.n }, (_, i) => g.mean + (spread * (2 * i - (g.n - 1))) / (g.n - 1)));
}

/** xs から n 個を、くじで（同じ物は2回選ばず）取り出して平均する。times 回くり返す */
export function drawnMeans(xs: number[], n: number, times: number, seed: number): number[] {
  const r = createRandom(seed);
  return Array.from({ length: times }, () => dataMean(sampleWithout(r, xs, n)));
}

/** xs から n 個を、1個ずつ戻しながら取り出し、偏差の2乗の和を by で割る。times 回くり返す（同じ種なら、by だけ替えても同じ標本） */
export function drawnVars(xs: number[], n: number, by: number, times: number, seed: number): number[] {
  const r = createRandom(seed);
  return Array.from({ length: times }, () => {
    const got = Array.from({ length: n }, () => xs[Math.floor(r.next() * xs.length)]!);
    const m = dataMean(got);
    return got.reduce((t, v) => t + (v - m) ** 2, 0) / by;
  });
}

/** 2つの層（値は層ごとに固定）へ、a を ka 個・b を kb 個だけ1つ目の層に入れたときの、合わせた平均 */
export function mixed(rows: { a: number; b: number }[], na: number, nb: number, ka: number, kb: number) {
  const an = [ka, na - ka],
    bn = [kb, nb - kb];
  if ([...an, ...bn].some((v) => v < 0)) throw new Error("mixed：人数が負になる");
  const avg = (n: number[], key: "a" | "b", all: number) => rows.reduce((t, r, i) => t + n[i]! * r[key], 0) / all;
  return { an, bn, a: avg(an, "a", na), b: avg(bn, "b", nb) };
}

/** ずらした自分との自己相関（系列全体の平均と、偏差の2乗の和を1つずつ使う） */
export function selfCorr(y: number[], lag: number): number {
  const m = dataMean(y);
  return y.slice(lag).reduce((t, v, i) => t + (v - m) * (y[i]! - m), 0) / y.reduce((t, v) => t + (v - m) ** 2, 0);
}

/** 代表の値 a からの外れ方：距離の合計 abs と、2乗の合計 sq */
export const misses = (x: number[], a: number) => ({
  abs: x.reduce((t, v) => t + Math.abs(v - a), 0),
  sq: x.reduce((t, v) => t + (v - a) ** 2, 0),
});

/** いちばん大きい値の z（n で割る標準偏差）と、上の柵（Q3＋1.5×四分位範囲。上下の半分の中央値で決める） */
export function topZ(x: number[]): { mean: number; sd: number; z: number; fence: number } {
  const v = [...x].sort((a, b) => a - b),
    h = Math.floor(v.length / 2);
  const mean = dataMean(v),
    sd = Math.sqrt(dataMean(v.map((e) => (e - mean) ** 2)));
  const q1 = dataMedian(v.slice(0, h)),
    q3 = dataMedian(v.slice(v.length - h));
  return { mean, sd, z: (v.at(-1)! - mean) / sd, fence: q3 + 1.5 * (q3 - q1) };
}

/** n 個の量の合計の分散。どの量の分散も v、どの2つの共分散も c（組は n(n−1)/2、1組ごとに共分散の2倍） */
export const sumVar = (n: number, v: number, c: number) => n * v + n * (n - 1) * c;

/** n 人が g 人ずつの組で来て、組の中は全員同じに決め、組どうしは互いに独立で、1人1人が買う確率は p。買う人数が 0〜n になる確率（組の数が二項分布。人数は g の倍数だけ） */
export function groupPmf(n: number, p: number, g: number): number[] {
  if (!(Number.isInteger(g) && g >= 1 && n % g === 0)) throw new Error(`組の人数 ${g} で ${n} 人を割り切れない`);
  const teams = modelPmf({ kind: "binom", n: n / g, p });
  return Array.from({ length: n + 1 }, (_, k) => (k % g === 0 ? teams[k / g]! : 0));
}
