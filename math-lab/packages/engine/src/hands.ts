// 体験ノート（ハンズオン）の計算（stats2-course の issue 1085）。画面を持たない純粋関数。
import { dataMean } from "./describe";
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
